export function Celebration() {
  return <div className="celebration" aria-hidden="true">
    {Array.from({ length: 14 }, (_, index) => <i key={index} style={{
      left: `${5 + index * 7}%`,
      background: ["#cefa69", "#d7c3ff", "#ffbed5", "#ffc66d"][index % 4],
      animationDelay: `${(index % 5) * 70}ms`,
      transform: `rotate(${index * 37}deg)`,
    }} />)}
  </div>;
}
