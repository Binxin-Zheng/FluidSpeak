from app.models.session import SessionState


ALLOWED_TRANSITIONS: dict[SessionState, set[SessionState]] = {
    SessionState.INIT: {SessionState.AI_PREPARING, SessionState.SESSION_END},
    SessionState.AI_PREPARING: {SessionState.AI_SPEAKING, SessionState.SESSION_END},
    SessionState.AI_SPEAKING: {SessionState.WAIT_USER, SessionState.SESSION_END},
    SessionState.WAIT_USER: {SessionState.USER_RECORDING, SessionState.PROCESSING_USER_AUDIO, SessionState.SESSION_END},
    SessionState.USER_RECORDING: {SessionState.WAIT_USER, SessionState.PROCESSING_USER_AUDIO, SessionState.SESSION_END},
    SessionState.PROCESSING_USER_AUDIO: {SessionState.WAIT_USER, SessionState.AI_PREPARING, SessionState.SESSION_END},
    SessionState.SESSION_END: set(),
}


class InvalidTransition(Exception):
    pass


class StateMachine:
    def __init__(self, initial: SessionState = SessionState.INIT):
        self.state = initial

    def transition(self, next_state: SessionState) -> SessionState:
        allowed = ALLOWED_TRANSITIONS[self.state]
        if next_state not in allowed:
            raise InvalidTransition(f"Invalid transition: {self.state} -> {next_state}")
        self.state = next_state
        return self.state
