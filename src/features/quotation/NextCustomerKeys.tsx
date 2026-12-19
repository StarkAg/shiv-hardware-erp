import { useNavigate } from 'react-router-dom'
import { FilePlus2, LayoutGrid } from 'lucide-react'
import { Button } from '../../components/ui'
import { inPosApp } from '../../lib/posApp'

/**
 * At the right of a quotation's keys in the touch look: New empties the same
 * product for the next customer, under a number of its own, and Products goes
 * to the product tiles. It took Home, Quote and the product before. On a phone
 * the keys row has no room to spare, so Home stays the way there.
 */
export function NextCustomerKeys({ onNew, guard = (go) => go() }: {
  /** Left out where there is nothing to empty (a fixed rate card, a saved quotation). */
  onNew?: () => void
  /** Asks first when rates typed on the screen are not saved. */
  guard?: (go: () => void) => void
}) {
  const navigate = useNavigate()
  if (!inPosApp) return null
  return (
    <div className="hidden shrink-0 gap-2 md:flex">
      {onNew && (
        <Button variant="outline" onClick={() => guard(onNew)} className="flex items-center justify-center gap-1.5">
          <FilePlus2 size={16} /> New
        </Button>
      )}
      <Button variant="outline" onClick={() => guard(() => navigate('/quote-options'))} className="flex items-center justify-center gap-1.5">
        <LayoutGrid size={16} /> Products
      </Button>
    </div>
  )
}
