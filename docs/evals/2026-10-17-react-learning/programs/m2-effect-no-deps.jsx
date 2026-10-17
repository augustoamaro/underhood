function App() {
  const [n, setN] = useState(0);
  const [other, setOther] = useState(0);

  useEffect(() => {
    console.log("effect ran, n is", n);
  });

  return (
    <div>
      <button onClick={() => setN(n + 1)}>n: {n}</button>
      <button onClick={() => setOther(other + 1)}>other: {other}</button>
    </div>
  );
}

render(<App />);
