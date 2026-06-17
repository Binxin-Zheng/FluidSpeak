# Product Scope — MVP

## Goal

Create a simple AI-driven IELTS Part 1 speaking practice demo.

The user chooses a practice on the landing page, enters a live practice room, listens to the AI examiner, records an answer, submits it, and continues until the fixed question set is complete or 5 minutes pass.

## Fixed demo topic

Assessment: IELTS Speaking Part 1  
Topic: Travel

Questions:

1. Do you like travelling?
2. Which city or country do you want to travel to in the future?
3. What is your favorite method of travel? Train, plane, or car?
4. Who do you prefer to travel with?

## MVP behaviors

- AI asks one question at a time.
- User cannot submit audio while AI is speaking.
- UI clearly shows when the microphone is locked / not listening.
- User manually clicks Submit to finish an answer, because students may pause or hesitate.
- The session timer starts when practice begins.
- If the session exceeds 5 minutes, do not ask another question after the current user answer. Send a fixed ending.
- Store transcript in memory for MVP. Add database later.

## Out of scope

- OAC integration.
- Lip sync.
- Realtime barge-in.
- Video understanding.
- Production-scale deployment.
- Real login and database persistence in phase 1.
