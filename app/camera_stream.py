import asyncio
import ssl
import struct


def _auth_packet(access_code: str) -> bytes:
    """80-байтный auth-пакет для камеры Bambu (как в MCP camera_snapshot)."""
    buf = bytearray(80)
    struct.pack_into("<I", buf, 0, 0x40)
    struct.pack_into("<I", buf, 4, 0x3000)
    buf[16:20] = b"bblp"
    code = access_code.encode("ascii")
    buf[48 : 48 + len(code)] = code
    return bytes(buf)


async def mjpeg(host: str, access_code: str):
    """Генератор MJPEG-кадров с камеры принтера (TLS :6000).

    Формат потока: 16-байтовый заголовок (первые 3 байта — размер кадра LE),
    затем JPEG-кадр. Отдаём как multipart/x-mixed-replace для <img>.
    """
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    reader = writer = None
    try:
        reader, writer = await asyncio.open_connection(host, 6000, ssl=ctx)
        writer.write(_auth_packet(access_code))
        await writer.drain()

        pending = b""
        while True:
            chunk = await reader.read(65536)
            if not chunk:
                break
            pending += chunk
            while True:
                if len(pending) < 16:
                    break
                size = pending[0] | (pending[1] << 8) | (pending[2] << 16)
                if len(pending) < 16 + size:
                    break
                frame = pending[16 : 16 + size]
                pending = pending[16 + size :]
                # валидный JPEG: SOI (FF D8) … EOI (FF D9)
                if frame[:2] == b"\xff\xd8" and frame[-2:] == b"\xff\xd9":
                    yield (
                        b"--frame\r\n"
                        b"Content-Type: image/jpeg\r\n"
                        b"Content-Length: "
                        + str(len(frame)).encode("ascii")
                        + b"\r\n\r\n"
                        + frame
                        + b"\r\n"
                    )
    except (asyncio.CancelledError, ConnectionError, ssl.SSLError, OSError):
        pass
    finally:
        if writer is not None:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:  # noqa: BLE001
                pass
