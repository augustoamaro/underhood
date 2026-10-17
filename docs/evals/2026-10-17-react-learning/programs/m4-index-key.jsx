function Item({ name }) {
  const [times, setTimes] = useState(0);
  return (
    <li>
      <button onClick={() => setTimes(times + 1)}>
        {name}: {times}
      </button>
    </li>
  );
}

function App() {
  const [queue, setQueue] = useState(["Ana", "Bia", "Caio"]);
  return (
    <div>
      <button onClick={() => setQueue([queue[2], queue[0], queue[1]])}>Rotate</button>
      <ul>
        {queue.map((name, i) => (
          <Item key={i} name={name} />
        ))}
      </ul>
    </div>
  );
}

render(<App />);
