from langchain_core.tools import tool
from langchain_ollama import ChatOllama

from . import bambu, config


def _g(s: dict, *keys, default="—"):
    for k in keys:
        if isinstance(s, dict) and k in s:
            return s[k]
    return default


def _summarize_status(s) -> str:
    state = _g(s, "gcode_state")
    pct = _g(s, "mc_percent")
    return (
        f"Сопло: {_g(s, 'nozzle_temper')}°C, стол: {_g(s, 'bed_temper')}°C, "
        f"камера: {_g(s, 'chamber_temper')}°C, состояние: {state}, "
        f"прогресс: {pct}%, слой {_g(s, 'layer_num')}/{_g(s, 'total_layer_num')}, "
        f"осталось: {_g(s, 'mc_remaining_time')} мин"
    )


@tool
async def get_printer_status() -> str:
    """Текущий статус принтера: температуры сопла/стола/камеры, состояние и прогресс печати."""
    s = await bambu.bambu.status()
    return _summarize_status(s)


@tool
async def pause_print() -> str:
    """Поставить текущую печать на паузу."""
    return str(await bambu.bambu.pause())


@tool
async def resume_print() -> str:
    """Возобновить печать после паузы."""
    return str(await bambu.bambu.resume())


@tool
async def stop_print() -> str:
    """Остановить текущую печать."""
    return str(await bambu.bambu.stop_print())


_agent = None


def reset():
    """Сбросить закэшированного агента (после смены настроек Ollama)."""
    global _agent
    _agent = None


async def get_agent():
    global _agent
    if _agent is None:
        from langchain.agents import create_agent

        llm = ChatOllama(
            model=config.OLLAMA_MODEL,
            base_url=config.OLLAMA_BASE_URL,
            temperature=0,
        )
        _agent = create_agent(
            llm,
            [get_printer_status, pause_print, resume_print, stop_print],
            system_prompt=(
                "Ты помощник по 3D-печати. Отвечай по-русски, кратко. "
                "Паузу/возобновление/остановку печати выполняй только по явной просьбе."
            ),
        )
    return _agent


async def chat(message: str) -> str:
    agent = await get_agent()
    result = await agent.ainvoke(
        {"messages": [{"role": "user", "content": message}]}
    )
    for m in reversed(result.get("messages", [])):
        if getattr(m, "type", None) == "ai" and getattr(m, "content", ""):
            return m.content
    return ""
