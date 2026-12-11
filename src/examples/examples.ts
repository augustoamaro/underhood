export const examples = [
  {
    id: "variable",
    name: "Variables",
    filename: "variables.js",
    concept: "A place for every value",
    description: "Create a variable, then watch its value change.",
    code: "let score = 10;\nscore = 20;",
  },
  {
    id: "if",
    name: "If / else",
    filename: "decisions.js",
    concept: "One condition. Two paths.",
    description:
      "Read a value, test a condition, and follow the chosen branch.",
    code: 'const age = 20;\n\nif (age >= 18) {\n  console.log("adult");\n} else {\n  console.log("minor");\n}',
  },
  {
    id: "while",
    name: "While loop",
    filename: "while-loop.js",
    concept: "A little loop, made visible.",
    description:
      "Follow a value from memory to the console, one iteration at a time.",
    code: "let i = 0;\n\nwhile (i < 3) {\n  console.log(i);\n  i++;\n}",
  },
  {
    id: "for",
    name: "For loop",
    filename: "for-loop.js",
    concept: "Four stages. One loop.",
    description: "Initialize, compare, execute, update. Then come back around.",
    code: "for (let i = 0; i < 3; i++) {\n  console.log(i);\n}",
  },
  {
    id: "break-continue",
    name: "Break & continue",
    filename: "skip-and-stop.js",
    concept: "Skip a turn. Or stop the loop.",
    description:
      "Skip one iteration with continue, leave early with break, and pick a value with ? :.",
    code: 'for (let n = 1; n <= 6; n++) {\n  if (n === 2) continue;\n  if (n === 5) break;\n\n  const kind = n % 2 === 0 ? "even" : "odd";\n  console.log(n, kind);\n}\n\nconsole.log("done");',
  },
  {
    id: "reference",
    name: "Value vs reference",
    filename: "one-box-two-names.js",
    concept: "Two names. One box.",
    description:
      "Copy a number and you get a second number. Copy an array and you get a second arrow to the same array.",
    code: "let a = 1;\nlet b = a;\nb = 2;\n\nconst list = [1, 2];\nconst same = list;\nsame[2] = 3;\n\nconsole.log(a, b);\nconsole.log(list, list === same);",
  },
  {
    id: "array",
    name: "Arrays",
    filename: "shopping-list.js",
    concept: "A row of numbered cells.",
    description:
      "Push, walk through with for…of, and see why taking from the front costs more than taking from the back.",
    code: 'const cart = ["tea"];\ncart.push("milk", "rice");\n\nlet letters = 0;\nfor (const item of cart) {\n  letters += item === "tea" ? 3 : 4;\n}\n\nconst last = cart.pop();\nconst first = cart.shift();\n\nconsole.log(cart, first, last, letters);',
  },
  {
    id: "swap",
    name: "Swap two entries",
    filename: "swap.js",
    concept: "Two values trade places.",
    description:
      "The right side is read in full before anything is written, so no temporary variable of your own is needed.",
    code: "const xs = [3, 1, 2];\n\n[xs[0], xs[1]] = [xs[1], xs[0]];\n\nconsole.log(xs);",
  },
  {
    id: "map-filter",
    name: "map / filter / reduce",
    filename: "prices.js",
    concept: "A function, called once per entry.",
    description:
      "No magic: each method calls your function for every entry, and you can watch every call go on and off the stack.",
    code: "const prices = [10, 25, 40];\n\nconst cheap = prices.filter((p) => p < 30);\nconst doubled = cheap.map((p) => p * 2);\nconst total = doubled.reduce((sum, p) => sum + p, 0);\n\nconsole.log(cheap, doubled, total);",
  },
  {
    id: "set-vs-includes",
    name: "Set vs includes",
    filename: "lookup.js",
    concept: "Found by its key, or found by walking.",
    description:
      "A Set goes straight to the value in one step. An array has no index of its values, so includes compares the entries one by one.",
    code: "const ids = [3, 8, 1, 9, 4, 7, 2];\nconst seen = new Set(ids);\n\n// A Set goes straight to the value.\nconsole.log(seen.has(2));\n\n// An array looks at each entry in turn.\nconsole.log(ids.includes(2));",
  },
  {
    id: "object",
    name: "Objects & this",
    filename: "account.js",
    concept: "this is whatever stands before the dot.",
    description:
      "A method finds its object through this; destructuring and spread take an object apart and build a new one.",
    code: 'const account = {\n  owner: "Ana",\n  balance: 100,\n  deposit(amount) {\n    this.balance += amount;\n    return this.balance;\n  },\n};\n\naccount.deposit(50);\n\nconst { owner, balance } = account;\nconst copy = { ...account, owner: "Bia" };\n\nconsole.log(owner, balance, copy.owner, copy === account);',
  },
  {
    id: "function",
    name: "Functions",
    filename: "functions.js",
    concept: "Into a function. Back with a value.",
    description:
      "Watch arguments become parameters and a result return to its caller.",
    code: "function sum(a, b) {\n  const total = a + b;\n  return total;\n}\n\nconst result = sum(2, 3);\n\nconsole.log(result);",
  },
  {
    id: "try-catch",
    name: "Try / catch",
    filename: "errors.js",
    concept: "A throw jumps. A catch lands it.",
    description:
      "Watch a throw abandon two calls, land in the catch, and finally run regardless.",
    code: 'function check(age) {\n  if (age < 0) {\n    throw "age cannot be negative";\n  }\n  return age;\n}\n\nfunction register(age) {\n  const valid = check(age);\n  console.log("registered", valid);\n}\n\ntry {\n  register(30);\n  register(-1);\n} catch (problem) {\n  console.log("failed:", problem);\n} finally {\n  console.log("done");\n}',
  },
  {
    id: "closure",
    name: "Closures",
    filename: "counter.js",
    concept: "A function remembers where it was born.",
    description:
      "make() finishes, yet its variable lives on: the returned function still holds it.",
    code: "function makeCounter() {\n  let count = 0;\n\n  return () => {\n    count++;\n    return count;\n  };\n}\n\nconst next = makeCounter();\n\nconsole.log(next());\nconsole.log(next());",
  },
  {
    id: "class",
    name: "Classes",
    filename: "account.class.js",
    concept: "Many boxes, one place for their behaviour.",
    description:
      "Two accounts made from the same class, and a method that changes one of them.",
    code: 'class Account {\n  constructor(owner, balance) {\n    this.owner = owner;\n    this.balance = balance;\n  }\n\n  deposit(amount) {\n    this.balance += amount;\n    return this.balance;\n  }\n}\n\nconst ana = new Account("Ana", 100);\nconst bia = new Account("Bia", 50);\n\nana.deposit(20);\n\nconsole.log(ana.balance, bia.balance, ana instanceof Account);',
  },
  {
    id: "event-loop",
    name: "Event loop",
    filename: "queue.js",
    concept: "Who runs now, who waits.",
    description:
      "The order nobody guesses: the program first, then microtasks, then timers.",
    code: 'console.log("1: the program runs");\n\nsetTimeout(() => {\n  console.log("4: the timer, after everything");\n}, 0);\n\nPromise.resolve().then(() => {\n  console.log("3: the microtask, before any timer");\n});\n\nconsole.log("2: still the program");',
  },
  {
    id: "await",
    name: "async / await",
    filename: "order.js",
    concept: "It waits, and the stack is free.",
    description:
      "An async function steps aside at await; the program carries on without it.",
    code: 'function wait(ms, value) {\n  return new Promise((resolve) => {\n    setTimeout(() => resolve(value), ms);\n  });\n}\n\nasync function order(name) {\n  console.log("ordering", name);\n  const item = await wait(10, name.toUpperCase());\n  return item;\n}\n\norder("coffee").then((item) => console.log("arrived", item));\n\nconsole.log("the program carries on");',
  },
  {
    id: "input",
    name: "Input & conversion",
    filename: "input-loop.ts",
    concept: "Your input becomes a value.",
    description:
      "Answer a prompt, convert its text to a number, and follow the loop.",
    code: 'const start = Number(prompt("Start counting at:"));\nconst end = Number(prompt("Stop at:"));\nconst step = Number(prompt("Count by:"));\n\nlet i: number = start;\n\nwhile (i <= end) {\n  console.log(i);\n  i += step;\n}',
  },
  {
    id: "template",
    name: "Template strings",
    filename: "accumulator.ts",
    concept: "Values become part of a string.",
    description: "Insert values into text while accumulating a running total.",
    code: "let i: number = 6;\nlet total: number = 0;\n\nwhile (i <= 12) {\n  console.log(`${total} + ${i} = ${total + i}`);\n  total = total + i;\n  i += 2;\n}\n\nconsole.log(`Final total: ${total}`);",
  },
  {
    id: "react-first",
    mode: "react",
    name: "First render",
    filename: "App.jsx",
    concept: "Components run first. Then the page changes.",
    description:
      "Two components render, and only then does React touch the browser.",
    code: 'function Title({ text }) {\n  return <h1 className="title">{text}</h1>;\n}\n\nfunction App() {\n  const name = "Ana";\n  return (\n    <div>\n      <Title text={"Hello, " + name} />\n      <p>You have {2 + 1} messages.</p>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-list",
    mode: "react",
    name: "Props & lists",
    filename: "Prices.jsx",
    concept: "One component, called once per item.",
    description: "A list built with map: each item is a component with props.",
    code: 'function Item({ name, price }) {\n  return (\n    <li>\n      {name}: <strong>${price}</strong>\n    </li>\n  );\n}\n\nfunction App() {\n  const items = [\n    { name: "coffee", price: 8 },\n    { name: "bread", price: 5 },\n  ];\n  return (\n    <ul>\n      {items.map((item) => (\n        <Item key={item.name} name={item.name} price={item.price} />\n      ))}\n    </ul>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-counter",
    mode: "react",
    name: "State & a click",
    filename: "Counter.jsx",
    concept: "Setting state asks for another render.",
    description:
      "Click the button in the Browser: the handler runs, the component renders again, one text changes.",
    code: "function Counter({ step }) {\n  const [n, setN] = useState(0);\n\n  return (\n    <div>\n      <p>Value: {n}</p>\n      <button onClick={() => setN(n + step)}>Add {step}</button>\n    </div>\n  );\n}\n\nrender(<Counter step={2} />);",
  },
  {
    id: "react-form",
    mode: "react",
    name: "A controlled input",
    filename: "Greeting.jsx",
    concept: "The input shows the state, not the other way round.",
    description:
      "Type in the Browser: each key runs onChange, sets state, and the page follows.",
    code: 'function App() {\n  const [name, setName] = useState("");\n\n  return (\n    <div>\n      <input\n        value={name}\n        onChange={(e) => setName(e.target.value)}\n        placeholder="your name"\n      />\n      <p>Hello, {name || "?"}</p>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-checkbox",
    mode: "react",
    name: "Checkbox & disabled",
    filename: "Settings.jsx",
    concept: "A checkbox sends a boolean, not its text value.",
    description:
      "Toggle the checkbox: checked becomes state, and the text field follows disabled.",
    code: 'function App() {\n  const [enabled, setEnabled] = useState(true);\n  const [name, setName] = useState("");\n\n  return (\n    <div>\n      <label>\n        <input\n          type="checkbox"\n          checked={enabled}\n          onChange={(e) => setEnabled(e.target.checked)}\n        />\n        Enabled\n      </label>\n      <input\n        value={name}\n        disabled={!enabled}\n        onChange={(e) => setName(e.target.value)}\n        placeholder="Your name"\n      />\n      <p>{enabled ? name || "Ready" : "Paused"}</p>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-form-submit",
    mode: "react",
    name: "Forms",
    filename: "SignUp.jsx",
    concept: "Controlled fields, and a form that does not reload.",
    description:
      "An input, a select and a textarea hold the state; Sign up runs onSubmit, and preventDefault keeps the page.",
    code: 'function App() {\n  const [name, setName] = useState("");\n  const [plan, setPlan] = useState("free");\n  const [note, setNote] = useState("");\n  const [sent, setSent] = useState(null);\n\n  function send(e) {\n    e.preventDefault();\n    setSent({ name, plan, note });\n  }\n\n  return (\n    <form onSubmit={send}>\n      <input\n        value={name}\n        onChange={(e) => setName(e.target.value)}\n        placeholder="your name"\n      />\n      <select value={plan} onChange={(e) => setPlan(e.target.value)}>\n        <option value="free">Free</option>\n        <option value="pro">Pro</option>\n      </select>\n      <textarea\n        value={note}\n        onChange={(e) => setNote(e.target.value)}\n        placeholder="a note"\n      />\n      <button>Sign up</button>\n      {sent && (\n        <p style={{ color: "green", fontWeight: 600 }}>\n          Welcome, {sent.name} ({sent.plan})\n        </p>\n      )}\n    </form>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-map-state",
    mode: "react",
    name: "Map in state",
    filename: "Votes.jsx",
    concept: "Changed in place is still the same Map.",
    description:
      "Change in place and React compares the same Map with itself: nothing renders. Copy it first and the new Map renders.",
    code: 'function Votes() {\n  const [votes, setVotes] = useState(new Map([["tea", 0]]));\n\n  function inPlace() {\n    setVotes(votes.set("tea", votes.get("tea") + 1));\n  }\n  function copy() {\n    setVotes(new Map(votes).set("tea", votes.get("tea") + 1));\n  }\n\n  return (\n    <div>\n      <p>Tea: {votes.get("tea")}</p>\n      <button onClick={inPlace}>Change in place</button>\n      <button onClick={copy}>Copy, then change</button>\n    </div>\n  );\n}\n\nrender(<Votes />);',
  },
  {
    id: "react-keys",
    mode: "react",
    name: "Lists & keys",
    filename: "Queue.jsx",
    concept: "A key says who is who.",
    description:
      "Click an item, then rotate the list: the nodes move, and each count follows its key.",
    code: 'function Item({ name }) {\n  const [times, setTimes] = useState(0);\n  return (\n    <li>\n      <button onClick={() => setTimes(times + 1)}>\n        {name}: {times}\n      </button>\n    </li>\n  );\n}\n\nfunction App() {\n  const [queue, setQueue] = useState(["Ana", "Bia", "Caio"]);\n  return (\n    <div>\n      <button onClick={() => setQueue([queue[2], queue[0], queue[1]])}>Rotate</button>\n      <ul>\n        {queue.map((name) => (\n          <Item key={name} name={name} />\n        ))}\n      </ul>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-effect",
    mode: "react",
    name: "Effects",
    filename: "Clicks.jsx",
    concept: "After the page, not during the render.",
    description:
      "An effect runs once the page is up to date, again when n changes, and cleans up first.",
    code: 'function App() {\n  const [n, setN] = useState(0);\n\n  useEffect(() => {\n    console.log("the page shows", n);\n    return () => console.log("cleaning up", n);\n  }, [n]);\n\n  return <button onClick={() => setN(n + 1)}>Clicks: {n}</button>;\n}\n\nrender(<App />);',
  },
  {
    id: "react-ref",
    mode: "react",
    name: "Refs",
    filename: "FocusField.jsx",
    concept: "A box that lasts, and a way to the page.",
    description:
      "useRef keeps a value without rendering again, and ref={…} reaches the input on the page to focus it.",
    code: 'function App() {\n  const field = useRef(null);\n  const clicks = useRef(0);\n\n  return (\n    <div>\n      <input ref={field} placeholder="your name" />\n      <button\n        onClick={() => {\n          clicks.current++;\n          field.current.focus();\n        }}\n      >\n        Focus the field\n      </button>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-reducer",
    mode: "react",
    name: "useReducer",
    filename: "Todos.jsx",
    concept: "Send an action; the reducer decides.",
    description:
      "dispatch only sends an action. On the next render the reducer works out the new list from it.",
    code: 'function reducer(todos, action) {\n  if (action.type === "add")\n    return [...todos, { id: todos.length + 1, text: action.text }];\n  if (action.type === "clear") return [];\n  return todos;\n}\n\nfunction App() {\n  const [todos, dispatch] = useReducer(reducer, [{ id: 1, text: "milk" }]);\n\n  return (\n    <div>\n      <button onClick={() => dispatch({ type: "add", text: "bread" })}>\n        Add bread\n      </button>\n      <button onClick={() => dispatch({ type: "clear" })}>Clear</button>\n      <ul>\n        {todos.map((todo) => (\n          <li key={todo.id}>{todo.text}</li>\n        ))}\n      </ul>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-renders",
    mode: "react",
    name: "Why it rendered",
    filename: "Renders.jsx",
    concept: "A child renders with its parent, unless memo skips it.",
    description:
      "Count renders App again. Plain renders with it for nothing; Kept is skipped, since useCallback keeps pick the same function.",
    code: 'function Plain({ onPick }) {\n  console.log("Plain renders");\n  return <button onClick={() => onPick("plain")}>Plain</button>;\n}\n\nconst Kept = memo(function Kept({ onPick }) {\n  console.log("Kept renders");\n  return <button onClick={() => onPick("kept")}>Kept</button>;\n});\n\nfunction App() {\n  const [count, setCount] = useState(0);\n  const [picked, setPicked] = useState("none");\n  const pick = useCallback((name) => setPicked(name), []);\n  const double = useMemo(() => count * 2, [count]);\n\n  return (\n    <div>\n      <button onClick={() => setCount(count + 1)}>Count: {count}</button>\n      <p>\n        Double: {double}. Picked: {picked}.\n      </p>\n      <Plain onPick={pick} />\n      <Kept onPick={pick} />\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-shop",
    mode: "react",
    name: "A small shop",
    filename: "Shop.jsx",
    concept: "One click, followed through a whole app.",
    description:
      "Add sets two states, and React renders once for both. App's children render with it, memo skips the product cards, and the toast's effect runs after the commit.",
    code: 'const products = [\n  { id: 1, name: "Mug", price: 12 },\n  { id: 2, name: "Pen", price: 3 },\n  { id: 3, name: "Tee", price: 18 },\n  { id: 4, name: "Cap", price: 15 },\n  { id: 5, name: "Bag", price: 30 },\n];\nconst categories = ["Home", "Office", "Wear", "Travel"];\n\nfunction Logo() {\n  return <strong>Corner Shop</strong>;\n}\n\nfunction NavLink({ label }) {\n  return <span>{label} </span>;\n}\n\nfunction Nav() {\n  return (\n    <p>\n      <NavLink label="Home" />\n      <NavLink label="Deals" />\n      <NavLink label="Help" />\n    </p>\n  );\n}\n\nfunction CartBadge({ count }) {\n  return <span>Cart: {count}</span>;\n}\n\nfunction Toast({ text }) {\n  useEffect(() => {\n    console.log("toast shown:", text);\n  }, [text]);\n\n  return <p>{text}</p>;\n}\n\nfunction Header({ count, toast }) {\n  return (\n    <div>\n      <Logo />\n      <Nav />\n      <CartBadge count={count} />\n      {toast && <Toast text={toast} />}\n    </div>\n  );\n}\n\nfunction Category({ name }) {\n  return <li>{name}</li>;\n}\n\nfunction Categories() {\n  return (\n    <ul>\n      {categories.map((name) => (\n        <Category key={name} name={name} />\n      ))}\n    </ul>\n  );\n}\n\nfunction Price({ value }) {\n  return <em>${value}</em>;\n}\n\nconst ProductCard = memo(function ProductCard({ product, onAdd }) {\n  return (\n    <li>\n      {product.name} <Price value={product.price} />{" "}\n      <button onClick={() => onAdd(product)}>Add</button>\n    </li>\n  );\n});\n\nfunction ProductList({ onAdd }) {\n  return (\n    <ul>\n      {products.map((product) => (\n        <ProductCard key={product.id} product={product} onAdd={onAdd} />\n      ))}\n    </ul>\n  );\n}\n\nfunction App() {\n  const [cart, setCart] = useState([]);\n  const [toast, setToast] = useState(null);\n  const add = useCallback((product) => {\n    setCart((items) => [...items, product]);\n    setToast(`Added ${product.name}`);\n  }, []);\n\n  return (\n    <div>\n      <Header count={cart.length} toast={toast} />\n      <Categories />\n      <ProductList onAdd={add} />\n    </div>\n  );\n}\n\nrender(<App />);',
  },
] as const;
export type Example = (typeof examples)[number];
