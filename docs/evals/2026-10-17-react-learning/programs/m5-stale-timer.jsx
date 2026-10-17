function App() {
  const [n, setN] = useState(0);

  function addLater() {
    setTimeout(() => setN(n + 1), 100);
    setTimeout(() => setN(n + 1), 200);
  }

  return <button onClick={addLater}>Add 2, later: {n}</button>;
}

render(<App />);
