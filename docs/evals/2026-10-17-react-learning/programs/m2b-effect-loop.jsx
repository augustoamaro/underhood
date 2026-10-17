function App() {
  const [n, setN] = useState(0);

  useEffect(() => {
    setN(n + 1);
  });

  return <p>Renders: {n}</p>;
}

render(<App />);
