function App() {
  const [items, setItems] = useState(["milk"]);

  function add() {
    items.push("bread");
    setItems(items);
  }

  return (
    <div>
      <button onClick={add}>Add bread</button>
      <p>{items.length} items: {items.join(", ")}</p>
    </div>
  );
}

render(<App />);
