import { GuaranteeList } from './features/bills/MarkedSales'
import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider, createHashRouter, Navigate } from 'react-router-dom'
import { ConvexProvider, ConvexReactClient } from 'convex/react'
import { setShopWhatsAppClient } from './lib/shopWhatsApp'
import { PinGate } from './lib/deviceTrust/PinGate.jsx'
import './index.css'
// The Signs look over the shared screens (DESIGN.md); the panel keeps its own.
import './counter-signs.css'
import './counter-look.css'
import { CounterLayout } from './components/CounterLayout'
import { PosNumberPad } from './components/PosNumberPad'
import { PosLetterKeys } from './components/PosLetterKeys'
import { PosHome } from './features/pos/PosHome'
import { PosBills } from './features/pos/PosBills'
import { inPosApp, posLetterKeys, startPosApp } from './lib/posApp'
import { ConvexSync } from './components/ConvexSync'
import { PhoneQuotePrinter } from './components/PhoneQuotePrinter'
import { QuotationBuilder } from './features/quotation/QuotationBuilder'
import { QuotationOptions } from './features/quotation/QuotationOptions'
import { QuoteHistory } from './features/quotation/QuoteHistory'
import { GuaranteeBuilder } from './features/guarantee/GuaranteeBuilder'
import { GuaranteeHistory } from './features/guarantee/GuaranteeHistory'
import { GuaranteeClaims } from './features/guarantee/GuaranteeClaims'
import { BillSelectPage } from './features/guarantee/BillSelectPage'
import { BillBrandCardsPage } from './features/guarantee/BillBrandCardsPage'
import { CardBacks } from './features/guarantee/CardBacks'
import { Inventory } from './features/inventory/Inventory'
import { RateManager } from './features/rates/RateManager'
import { AluminiumCosting } from './features/rates/AluminiumCosting'
import { SlipMaker } from './features/slip/SlipMaker'
import { PadMaker } from './features/pad/PadMaker'
import { Transport } from './features/transport/Transport'
import { Customers } from './features/customers/Customers'
import { Printers } from './features/print/Printers'
import { AppError, HOME, NotFound } from './components/RouteFallbacks'

import { startProperInputs } from './lib/properInputs'
import { startEnterFlow } from './lib/enterFlow'
import { startOfflineSync } from './lib/offlineSync'
import { hydrateStore, useStore } from './lib/store'
import { watchForNewBuild } from './lib/staleBuild'

// The PDF and print code still load on first use; a tab from before a deploy reloads.
watchForNewBuild()

// A sign is white: no dark mode on the counter, whatever the panel was set to.
document.documentElement.classList.remove('dark')

// Inside the Shiv Counter Android app: the touch look, and the phone's own
// sharing and printing (lib/posApp). Nothing changes anywhere else.
startPosApp()

// The counter opens on the quotation chooser (in the Android app, on its home
// screen of tiles); the recovery screens' Home button goes there, not to the
// panel's /home.
const START = inPosApp ? '/pos' : '/quote-options'
HOME.path = START

/**
 * The counter, as its own site.
 *
 * Everything a customer is standing in front of you for: a quotation, a
 * guarantee card, a handwritten slip, what a sheet costs, what the toto
 * charges. None of it posts to an account, which is why it can live apart from
 * the books at all.
 *
 * The same `src/` as the panel — this is a second entry point of one project,
 * not a second copy of it.
 */

startProperInputs()
// Enter walks every form box to box and lands on Print — see lib/enterFlow.
startEnterFlow()
// Retry cards/quotations whose cloud save failed (as the panel's main.tsx does).
// Without it a failed save sat in the queue until the next card was made.
startOfflineSync()

// Installed on a phone (Add to Home Screen) it opens at once and survives a
// bad signal. Only on the website: the desktop app loads from disk.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/counter-sw.js', { updateViaCache: 'none' }).catch(() => undefined)
  })
}

const CONVEX_URL = (import.meta.env.VITE_CONVEX_URL ?? '').trim()
const convex = CONVEX_URL ? new ConvexReactClient(CONVEX_URL) : null
setShopWhatsAppClient(convex)

// Same wheel rule as the panel: a trackpad nudge must never change an amount.
document.addEventListener(
  'wheel',
  (e) => {
    const field = document.activeElement
    if (field instanceof HTMLInputElement && field.type === 'number' && e.target === field) {
      field.blur()
    }
  },
  { passive: true, capture: true },
)

/**
 * The sale bill, on the phone POS only.
 *
 * The panel's own bill form and day book (features/bills/BillBuilder), saving
 * to the same books through the same cloud as the PC. Loaded on first use, and
 * only inside the Android app: the PC Counter and the website never fetch it.
 * Its links to an account's ledger come back to the list of bills, the ledger pages
 * being the panel's.
 */
const BillBuilder = React.lazy(() => import('./features/bills/BillBuilder').then((m) => ({ default: m.BillBuilder })))
const bill = <React.Suspense fallback={null}><BillBuilder /></React.Suspense>
const billRoutes = inPosApp
  ? [
      { path: 'bill-list', element: <PosBills /> },
      { path: 'day', element: bill },
      { path: 'bills', element: bill },
      { path: 'bills/voucher/:voucherId', element: bill },
      { path: 'bills/:id', element: bill },
      { path: 'ledger/*', element: <Navigate to="/bill-list" replace /> },
    ]
  : []

const router = createHashRouter([
  {
    path: '/',
    element: <CounterLayout />,
    errorElement: <AppError />,
    children: [
      { index: true, element: <Navigate to={START} replace /> },
      { path: 'pos', element: <PosHome /> },
      ...billRoutes,
      { path: 'quote-options', element: <QuotationOptions /> },
      { path: 'quote', element: <QuotationBuilder /> },
      { path: 'quote/:id', element: <QuotationBuilder /> },
      { path: 'product/:category', element: <QuotationBuilder /> },
      { path: 'history', element: <QuoteHistory /> },
      { path: 'history/:id', element: <QuoteHistory /> },
      { path: 'guarantee/card', element: <GuaranteeBuilder layout="card" /> },
      { path: 'guarantee/a4', element: <GuaranteeBuilder layout="a4" /> },
      { path: 'guarantee/backs', element: <CardBacks /> },
      { path: 'guarantee/history', element: <GuaranteeHistory /> },
      { path: 'guarantee/history/:id', element: <GuaranteeHistory /> },
      { path: 'guarantee/claims', element: <GuaranteeClaims cardLinks /> },
      { path: 'guarantee/list', element: <GuaranteeList /> },
      { path: 'guarantee/select-bill', element: <BillSelectPage /> },
      { path: 'guarantee/bill/:billId', element: <BillBrandCardsPage /> },
      // The catalogue and its rates are what a quotation is built out of, so
      // they live beside it rather than with the books.
      { path: 'inventory', element: <Inventory /> },
      { path: 'inventory/:tab', element: <Inventory /> },
      { path: 'inventory/:tab/:openId', element: <Inventory /> },
      { path: 'rates', element: <RateManager /> },
      { path: 'rates/:category', element: <RateManager /> },
      { path: 'aluminium-rates', element: <AluminiumCosting /> },
      { path: 'aluminium-rates/:product', element: <AluminiumCosting /> },
      { path: 'slip', element: <SlipMaker /> },
      { path: 'pad', element: <PadMaker /> },
      { path: 'transport', element: <Transport /> },
      { path: 'transport/:view', element: <Transport /> },
      { path: 'customers', element: <Customers /> },
      { path: 'printers', element: <Printers /> },
      { path: '*', element: <NotFound /> },
    ],
  },
], { future: { v7_relativeSplatPath: true } })

/**
 * <ConvexSync> is not optional here.
 *
 * The quotation catalogue — every item, rate and brand set a quotation is built
 * from — lives in the Zustand store, and this is the only thing that fills it
 * from Convex. Without it the counter opens with an empty product list and no
 * way to know why, which is exactly how it shipped the first time.
 */
const app = convex
  ? (
    <ConvexProvider client={convex}>
      {/* The shop PIN once per device; nothing reaches the server before it. */}
      <PinGate convexUrl={CONVEX_URL} app="Counter" client={convex}>
        <ConvexSync />
        <PhoneQuotePrinter />
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
        {inPosApp && <PosNumberPad />}
        {posLetterKeys && <PosLetterKeys />}
      </PinGate>
    </ConvexProvider>
  )
  : (
    <>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
      {inPosApp && <PosNumberPad />}
        {posLetterKeys && <PosLetterKeys />}
    </>
  )

// Drawn once this device's copy is read from IndexedDB, so nothing on screen
// (or synced) starts from the empty defaults. A failed read draws anyway.
void hydrateStore().catch(() => undefined).then(() => {
  useStore.getState().normalizeCustomerNames()
  // A bill saved on the phone goes to the books, and its photos with it, in
  // the background, as on the PC (main.tsx).
  if (inPosApp) {
    void import('./lib/postOutbox').then((m) => m.startPostOutbox())
    void import('./lib/billPhotoOutbox').then((m) => m.startBillPhotoOutbox())
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>{app}</React.StrictMode>,
  )
})
