import asyncio
import json
import os
import time
from contextlib import AsyncExitStack

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from . import config


class BambuError(RuntimeError):
    """Ошибка от Bambu MCP-сервера (в т.ч. отказ из-за отсутствия подтверждения)."""


class BambuMCP:
    """Постоянная stdio-сессия к Bambu Lab MCP-серверу (Node).

    Сервер сам читает ~/.bambu-mcp/credentials.json и авто-подключается к
    принтеру по MQTT при старте, поэтому статус кэшируется в реальном времени.
    """

    def __init__(self) -> None:
        self._owner: asyncio.Task | None = None
        self._shutdown = asyncio.Event()
        self._session: ClientSession | None = None
        self._lock = asyncio.Lock()
        self._last_pushall = 0.0

    def _params(self) -> StdioServerParameters:
        # учётки принтера передаём MCP через env (приоритетнее credentials.json)
        env = dict(os.environ)
        p = config.PRINTER
        if p.get("host"):
            env["BAMBU_LAB_MQTT_HOST"] = p["host"]
        if p.get("access_code"):
            env["BAMBU_LAB_MQTT_PASSWORD"] = p["access_code"]
        if p.get("device_id"):
            env["BAMBU_LAB_DEVICE_ID"] = p["device_id"]
        # writable tmp для нарезки (в песочнице пишется только workspace)
        tmp = config.DATA_DIR / "tmp"
        tmp.mkdir(parents=True, exist_ok=True)
        env["BAMBU_MCP_TMP"] = str(tmp)
        return StdioServerParameters(
            command="node",
            args=[config.BAMBU_MCP_JS],
            cwd=config.BAMBU_MCP_DIR,
            env=env,
        )

    async def _serve(self, ready: asyncio.Future, shutdown: asyncio.Event) -> None:
        # AnyIO requires the same task to enter and leave the stdio cancel scope.
        try:
            async with AsyncExitStack() as stack:
                read, write = await stack.enter_async_context(stdio_client(self._params()))
                session = await stack.enter_async_context(ClientSession(read, write))
                await session.initialize()
                ready.set_result(session)
                await shutdown.wait()
        except BaseException as exc:
            if ready.done():
                raise
            ready.set_exception(exc)

    async def start(self) -> None:
        async with self._lock:
            ready = asyncio.get_running_loop().create_future()
            shutdown = asyncio.Event()
            owner = asyncio.create_task(self._serve(ready, shutdown))
            try:
                session = await asyncio.shield(ready)
            except BaseException:
                shutdown.set()
                raise
            old = self._owner
            self._shutdown.set()
            self._owner, self._shutdown, self._session = owner, shutdown, session
            if old:
                await old

    async def stop(self) -> None:
        async with self._lock:
            self._shutdown.set()
            if self._owner:
                await self._owner
            self._owner = self._session = None

    async def restart(self) -> None:
        await self.start()

    @property
    def session(self) -> ClientSession:
        if self._session is None:
            raise RuntimeError("Bambu MCP-сессия не запущена")
        return self._session

    async def call(self, name: str, arguments: dict | None = None) -> object:
        async with self._lock:
            result = await self.session.call_tool(name, arguments or {})
        text = "\n".join(
            c.text for c in result.content if getattr(c, "type", None) == "text"
        )
        if getattr(result, "isError", False):
            raise BambuError(f"{name}: {text}")
        try:
            return json.loads(text)
        except (json.JSONDecodeError, TypeError):
            return text

    # --- helpers по печати ---
    async def status(self):
        return await self.call("printer_get_cached_status")

    async def refresh_status(self):
        """Полный pushall-статус (включает AMS). Троттлится: не чаще раза в 5 мин."""
        now = time.monotonic()
        if now - self._last_pushall < 300:
            return await self.status()
        self._last_pushall = now
        return await self.call("printer_get_status")

    async def version(self):
        return await self.call("printer_get_version")

    async def filament(self):
        return await self.call("ams_filament_mapping")

    async def upload(self, local_path: str, remote_path: str):
        return await self.call(
            "ftp_upload_file",
            {
                "host": config.PRINTER["host"],
                "password": config.PRINTER["access_code"],
                "local_path": local_path,
                "remote_path": remote_path,
                "confirmDangerousAction": True,
            },
        )

    async def print_file(self, file: str, **kwargs):
        args: dict = {"file": file, "confirmDangerousAction": True}
        args.update({k: v for k, v in kwargs.items() if v is not None})
        return await self.call("printer_print_file", args)

    async def pause(self):
        return await self.call("printer_pause", {"confirmDangerousAction": True})

    async def resume(self):
        return await self.call("printer_resume", {"confirmDangerousAction": True})

    async def stop_print(self):
        return await self.call("printer_stop", {"confirmDangerousAction": True})

    async def set_speed(self, profile: str | None = None, speed: int | None = None):
        args: dict = {"confirmDangerousAction": True}
        if profile:
            args["profile"] = profile
        if speed is not None:
            args["speed"] = speed
        return await self.call("printer_set_speed", args)

    async def camera(self, output_path: str):
        return await self.call(
            "camera_snapshot",
            {
                "host": config.PRINTER["host"],
                "password": config.PRINTER["access_code"],
                "output_path": output_path,
            },
        )

    async def send_gcode(self, gcode: str):
        return await self.call(
            "printer_send_gcode", {"gcode": gcode, "confirmDangerousAction": True}
        )

    async def slice(self, input_path: str, output_path: str | None = None):
        """Нарезка .3mf через OrcaSlicer (MCP slice_3mf)."""
        args: dict = {"input_path": input_path}
        if output_path:
            args["output_path"] = output_path
        return await self.call("slice_3mf", args)


bambu = BambuMCP()
