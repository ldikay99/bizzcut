"""Evita que Python se quede colgado en Windows. Al importar scipy, Python (3.12 o más nuevo) le pregunta la arquitectura al
servicio WMI; si ese servicio está atascado, espera para siempre. Sin esa respuesta usa las variables de entorno, que bastan."""
import sys
if sys.platform == "win32":
    import platform
    def _no(*a): raise OSError("sin WMI")
    platform._wmi_query = _no
