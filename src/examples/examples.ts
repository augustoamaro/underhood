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
    code: 'class Conta {\n  constructor(dono, saldo) {\n    this.dono = dono;\n    this.saldo = saldo;\n  }\n\n  depositar(valor) {\n    this.saldo += valor;\n    return this.saldo;\n  }\n}\n\nconst ana = new Conta("Ana", 100);\nconst bia = new Conta("Bia", 50);\n\nana.depositar(20);\n\nconsole.log(ana.saldo, bia.saldo, ana instanceof Conta);',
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
    filename: "pedido.js",
    concept: "It waits, and the stack is free.",
    description:
      "An async function steps aside at await; the program carries on without it.",
    code: 'function espera(ms, valor) {\n  return new Promise((resolve) => {\n    setTimeout(() => resolve(valor), ms);\n  });\n}\n\nasync function pedido(nome) {\n  console.log("pedindo", nome);\n  const item = await espera(10, nome.toUpperCase());\n  return item;\n}\n\npedido("cafe").then((item) => console.log("chegou", item));\n\nconsole.log("o programa segue");',
  },
  {
    id: "input",
    name: "Input & conversion",
    filename: "input-loop.ts",
    concept: "Your input becomes a value.",
    description:
      "Answer a prompt, convert its text to a number, and follow the loop.",
    code: 'const valorInicial = Number(prompt("Digite o valor inicial: "));\nconst valorFinal = Number(prompt("Digite o valor final: "));\nconst incremento = Number(prompt("Digite o incremento"));\n\nlet i: number = valorInicial;\n\nwhile (i <= valorFinal) {\n  console.log(i);\n  i += incremento;\n}',
  },
  {
    id: "template",
    name: "Template strings",
    filename: "accumulator.ts",
    concept: "Values become part of a string.",
    description: "Insert values into text while accumulating a running total.",
    code: "let i: number = 6;\nlet acumulador: number = 0;\n\nwhile (i <= 100) {\n  console.log(`${acumulador} + ${i} = ${acumulador + i}`);\n  acumulador = acumulador + i;\n  i += 2;\n}\n\nconsole.log(`Resultado final: ${acumulador}`);",
  },
  {
    id: "react-first",
    mode: "react",
    name: "First render",
    filename: "App.jsx",
    concept: "Components run first. Then the page changes.",
    description:
      "Two components render, and only then does React touch the browser.",
    code: 'function Titulo({ texto }) {\n  return <h1 className="titulo">{texto}</h1>;\n}\n\nfunction App() {\n  const nome = "Ana";\n  return (\n    <div>\n      <Titulo texto={"Olá, " + nome} />\n      <p>Você tem {2 + 1} recados.</p>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-counter",
    mode: "react",
    name: "State & a click",
    filename: "Contador.jsx",
    concept: "Setting state asks for another render.",
    description:
      "Click the button in the Browser: the handler runs, the component renders again, one text changes.",
    code: "function Contador({ passo }) {\n  const [n, setN] = useState(0);\n\n  return (\n    <div>\n      <p>Valor: {n}</p>\n      <button onClick={() => setN(n + passo)}>Somar {passo}</button>\n    </div>\n  );\n}\n\nrender(<Contador passo={2} />);",
  },
  {
    id: "react-effect",
    mode: "react",
    name: "Effects",
    filename: "Titulo.jsx",
    concept: "After the page, not during the render.",
    description:
      "An effect runs once the page is up to date, again when n changes, and cleans up first.",
    code: 'function App() {\n  const [n, setN] = useState(0);\n\n  useEffect(() => {\n    console.log("a página mostra", n);\n    return () => console.log("limpando", n);\n  }, [n]);\n\n  return <button onClick={() => setN(n + 1)}>Cliques: {n}</button>;\n}\n\nrender(<App />);',
  },
  {
    id: "react-keys",
    mode: "react",
    name: "Lists & keys",
    filename: "Fila.jsx",
    concept: "A key says who is who.",
    description:
      "Click an item, then rotate the list: the nodes move, and each count follows its key.",
    code: 'function Item({ nome }) {\n  const [vezes, setVezes] = useState(0);\n  return (\n    <li>\n      <button onClick={() => setVezes(vezes + 1)}>\n        {nome}: {vezes}\n      </button>\n    </li>\n  );\n}\n\nfunction App() {\n  const [fila, setFila] = useState(["Ana", "Bia", "Caio"]);\n  return (\n    <div>\n      <button onClick={() => setFila([fila[2], fila[0], fila[1]])}>Girar</button>\n      <ul>\n        {fila.map((nome) => (\n          <Item key={nome} nome={nome} />\n        ))}\n      </ul>\n    </div>\n  );\n}\n\nrender(<App />);',
  },
  {
    id: "react-form",
    mode: "react",
    name: "A controlled input",
    filename: "Saudacao.jsx",
    concept: "The input shows the state, not the other way round.",
    description:
      "Type in the Browser: each key runs onChange, sets state, and the page follows.",
    code: 'function App() {\n  const [nome, setNome] = useState("");\n\n  return (\n    <div>\n      <input\n        value={nome}\n        onChange={(e) => setNome(e.target.value)}\n        placeholder="seu nome"\n      />\n      <p>Olá, {nome || "?"}</p>\n    </div>\n  );\n}\n\nrender(<App />);',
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
    id: "react-list",
    mode: "react",
    name: "Props & lists",
    filename: "Lista.jsx",
    concept: "One component, called once per item.",
    description: "A list built with map: each item is a component with props.",
    code: 'function Item({ nome, preco }) {\n  return (\n    <li>\n      {nome}: <strong>R$ {preco}</strong>\n    </li>\n  );\n}\n\nfunction App() {\n  const itens = [\n    { nome: "café", preco: 8 },\n    { nome: "pão", preco: 5 },\n  ];\n  return (\n    <ul>\n      {itens.map((item) => (\n        <Item key={item.nome} nome={item.nome} preco={item.preco} />\n      ))}\n    </ul>\n  );\n}\n\nrender(<App />);',
  },
] as const;
export type Example = (typeof examples)[number];
