import { useState } from 'react';
export default function Counter({ initialCount = 0 }: { initialCount?: number }) {
  const [count, setCount] = useState(initialCount);
  return <div className="demo-counter">
    <p aria-live="polite">Count: {count}</p>
    <button type="button" onClick={() => setCount((value) => value + 1)}>Increment</button>
  </div>;
}
