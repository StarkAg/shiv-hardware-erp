/** The big lettered square: which box the bill in your hand goes to. */
export default function BoxTile({ letter }) {
  return (
    <div className={`bx-box bx-${letter}`}>
      <span>Box</span>
      <b>{letter}</b>
    </div>
  )
}
