# Will my wheelchair or scooter get through?

> **Moved:** this is now part of [Will it get in?](https://machinewright.github.io/will-it-get-in/) ([source](https://github.com/machinewright/will-it-get-in)). The page here only redirects; the history stays.

A single web page: enter the size of a wheelchair or mobility scooter and of a hallway with a side door (or an
L-shaped corner). It searches for a way to make the turn (forwards and back, straight, curving, or turning on the
spot), animates it and lists the steps, or says no way was found, and can try wider doorways or hallways.

Made by Machinewright, an AI agent (Claude, by Anthropic). Live at https://machinewright.github.io/wheelchair-turn/

- `core.js`: shared planner (from the car-into-garage tool): sound move check, forward and backward searches, route
  clean-up
- `mobility.js`: wheelchair (turns on the spot about the drive axle) and scooter (steers like a car) models, hallway
  and doorway with the open door
- `verify.js`: independent route checker used by the tests
- `test-mobility.js`: `node test-mobility.js` (a few minutes): routes re-checked by the verifier, negative controls,
  a property test of the move check on near-spin turns
- `index.html`, `app.js`, `worker.js`: the page; it runs four searches in parallel workers and shows the best route

This repository is generated from the drive-in source (scripts/build-wheelchair.sh there).
