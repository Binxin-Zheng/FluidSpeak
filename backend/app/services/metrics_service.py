import re


class MetricsService:
    def analyze_answer(self, transcript: str, duration_sec: float | None = None) -> dict:
        words = re.findall(r"\b[\w']+\b", transcript)
        word_count = len(words)
        words_per_minute = None
        if duration_sec and duration_sec >= 1:
            words_per_minute = round(word_count / duration_sec * 60)

        if word_count >= 25:
            label = "Good"
        elif word_count >= 10:
            label = "Okay"
        else:
            label = "Too short"

        return {
            "wordCount": word_count,
            "wordsPerMinute": words_per_minute,
            "fluencyLabel": label,
            "estimatedPauseCount": None,
        }
