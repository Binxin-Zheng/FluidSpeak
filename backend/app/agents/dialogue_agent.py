from app.models.session import TopicConfig


class DialogueAgent:
    """Deterministic dialogue controller for fixed IELTS Part 1 practice."""

    def __init__(self, topic: TopicConfig):
        self.topic = topic

    def get_next_question_text(self, question_index: int) -> str | None:
        if question_index >= len(self.topic.questions):
            return None
        return self.topic.questions[question_index].text

    def get_ending_text(self) -> str:
        return self.topic.endingText
