# Snake Game

A classic Snake game built with [Pixi.js](https://pixijs.com/) and vanilla JavaScript using OOP.

## How to Play

Open `index.html` in a browser — no build step or server required.

Use the **arrow keys** to control the snake. Select a game mode, then press **Play**.

## Game Modes

| Mode | Description |
|---|---|
| **Classic** | Dies on wall or body collision |
| **God Mode** | Wraps through edges, passes through its own body |
| **Walls** | Each food eaten spawns a new wall cell on the field |
| **Portal** | Two food items on the field at once — eating one teleports the head to the other |
| **Speed** | Each food eaten increases speed by 10% |

## Rules

- Field size: **20 × 20**
- Starting snake length: **3**
- Best score is saved in `localStorage`

## Project Structure

```
snake/
├── index.html   # Layout and styles
├── game.js      # Game logic (Vector2, Snake, ScoreManager, Renderer, GUI, Game)
└── README.md
```

## Classes

- **`Vector2`** — 2D grid position with equality and clone helpers
- **`Snake`** — body array, direction queue, step/collision logic
- **`ScoreManager`** — tracks current and best score, persists best to localStorage
- **`Renderer`** — all Pixi.js drawing across layered Graphics objects
- **`GUI`** — DOM buttons, radio inputs, score labels
- **`Game`** — main controller, game-state machine, loop management, mode rules
