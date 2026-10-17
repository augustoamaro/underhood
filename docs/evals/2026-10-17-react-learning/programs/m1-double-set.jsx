function Counter() {
  const [n, setN] = useState(0);

  function addTwice() {
    setN(n + 1);
    setN(n + 1);
  }
  function addTwiceUpdater() {
    setN((prev) => prev + 1);
    setN((prev) => prev + 1);
  }

  return (
    <div>
      <p>Count: {n}</p>
      <button onClick={addTwice}>Add twice</button>
      <button onClick={addTwiceUpdater}>Add twice, updater</button>
    </div>
  );
}

render(<Counter />);
