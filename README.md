# Underhood

See JavaScript, TypeScript and React run, one step at a time.

Underhood runs your program in its own interpreter and animates every step:
a value lights up in the code, travels to memory, the heap, the call stack or
the console, and stays there for you to inspect. You can step back to any
earlier state, so nothing has to be understood at full speed.

It runs entirely in the browser. No backend, credentials or external services.

![Underhood stepping through `same[2] = 3`: the value travels from the source code to the array in the heap, which both `list` and `same` point to](docs/screenshot.png)

## What you can see

- **Values and memory:** scopes, variables, and the heap, with a permanent
  arrow from each reference to its object. Copying a variable copies the
  arrow, not the box. Objects nothing points to turn to dust.
- **Functions:** the call stack, arguments travelling in, return values
  travelling back, and the scopes closures keep alive.
- **Asynchrony:** timers, promises, `async` / `await` and the event loop, with
  the microtask queue and timers on their own card.
- **React mode:** the render and commit phases, hooks, why each component
  rendered, and a simulated DOM and browser you can click, type in and submit.
- **Learning aids:** Predict (guess the next value before you see it),
  breakpoints, a dry-run trace table, and share links that carry the program
  in the URL fragment, which never reaches a server.

It ships with 31 editable examples (19 JS/TS, 12 React), or you can paste your
own code.

## Run locally

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev        # http://localhost:3000
```

| Command             | What it does               |
| ------------------- | -------------------------- |
| `npm test`          | Interpreter and UI tests   |
| `npm run typecheck` | Strict TypeScript          |
| `npm run lint`      | ESLint                     |
| `npm run build`     | Production build           |
| `npm start`         | Serve the production build |

Press **?** in the app for keyboard shortcuts.

## How it works

```text
source → Babel parser + validation → AST interpreter → events + state snapshots → playback → animated panels
```

The interpreter (`src/interpreter/`) is written from scratch. It never calls
`eval`, `new Function` or any host API, so a program cannot reach the real
DOM, the network or storage. Every built-in it supports (array methods,
`Math`, `JSON`, string methods, `Map`, `Set`, React hooks) is modelled by
hand, and anything else is refused by name.

Each step records a full, independent snapshot of the state. Going back just
selects an earlier snapshot; nothing is reversed. The animation layer
(`src/animation/`) only maps events to movement between cards and has no
example-specific logic.

## What's supported

Most everyday JavaScript: `let` / `const` / `var`, control flow, functions
and closures, arrays and objects with their common methods, destructuring and
spread, `Map` and `Set`, classes and `extends`, errors and `try` / `catch`,
JSON, promises, `async` / `await`, and `prompt()` input. TypeScript
annotations are erased, not type-checked.

React mode covers `useState`, `useReducer`, `useEffect`, `useRef`, `useMemo`,
`useCallback`, `React.memo`, keyed lists, custom hooks, controlled inputs and
forms, with event propagation and batching. Parity tests compare the
simulated page with real React.

Not supported yet: prototypes, getters and setters, static members, regular
expressions, `Date`, generators, modules, React context, and concurrent
rendering. Unsupported code gets a clear error instead of running natively.

Programs are bounded (20,000 characters, 50,000 operations, 5,000 steps, 40
call frames), so a runaway loop stops with a message instead of freezing the
page.

## Design notes

The design behind each feature lives in [`docs/`](docs/): the
[heap](docs/heap-design.md), [classes](docs/classes-design.md),
[Map and Set](docs/collections-design.md), [async](docs/async-design.md),
[trace table](docs/trace-table-design.md) and
[React](docs/react-design.md). [ROADMAP.md](ROADMAP.md) records what was
built and why.

## License

[MIT](LICENSE)
