# Topic Config Design

Topic configs should be JSON files so future speaking topics can be added without changing the state machine.

Example: `backend/app/topics/ielts_part1_travel.json`

```json
{
  "id": "ielts_part1_travel",
  "assessment": "IELTS",
  "part": "Part 1",
  "topic": "Travel",
  "timeLimitSec": 300,
  "questions": [
    {
      "id": "q1",
      "text": "Do you like travelling?"
    },
    {
      "id": "q2",
      "text": "Which city or country do you want to travel to in the future?"
    },
    {
      "id": "q3",
      "text": "What is your favorite method of travel? Train, plane, or car?"
    },
    {
      "id": "q4",
      "text": "Who do you prefer to travel with?"
    }
  ],
  "endingText": "Thank you. That is the end of this speaking practice. You did well completing the Part 1 questions. You can review your transcript and feedback now.",
  "scoringFocus": ["fluency", "coherence", "vocabulary"]
}
```

## Prompt design for optional LLM follow-up

For the MVP, ask fixed questions in order.

Later, allow the LLM to choose a short follow-up only within strict limits:

- Max one follow-up after a weak/short answer.
- Follow-up must stay on the same topic.
- State machine still controls session end and question index.
