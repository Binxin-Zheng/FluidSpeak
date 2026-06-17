import base64


def decode_base64_audio(data_base64: str) -> bytes:
    return base64.b64decode(data_base64)
