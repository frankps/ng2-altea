/**
 * Keyboard-wedge barcode scan (Zebra DS2278 and the same idea as the Phuket till).
 *
 * The scanner types the code very fast and then sends Enter. A finger on a
 * quantity is slower, so those digits stay in the field. A fast run of digits
 * is the code: it is taken out of whatever was focused and looked up.
 */

/** Quiet gap after the last scanner character. */
export const SCAN_SETTLE_MS = 150

/**
 * Gap that still belongs to one wedge burst. A finger on a quantity is slower,
 * so those digits stay in the field.
 */
export const SCAN_KEY_GAP_MS = 70

/** Scanner-shaped: no spaces, a digit, long enough that a name is unlikely. */
export function looksLikeBarcode(term: string): boolean {
  const value = (term ?? '').trim()
  return value.length >= 6 && /\d/.test(value) && !/\s/.test(value)
}

/**
 * The code to look up from the search box.
 * A pure code is used as typed. A long digit run stuck after a name
 * (the box still held the previous search) is the code.
 * A short letter prefix stays part of the code, so `AB12345678` is kept whole.
 */
export function barcodeFromSearch(term: string): string | null {
  const value = (term ?? '').trim()
  if (!value || /\s/.test(value))
    return null
  if (/^\d{6,}$/.test(value))
    return value
  const tail = value.match(/^(.+?)(\d{8,})$/)
  if (tail && tail[1].length >= 4 && /[a-z]/i.test(tail[1]))
    return tail[2]
  if (looksLikeBarcode(value))
    return value
  return null
}

export function focusProductSearch(): void {
  const el = document.getElementById('search-options')
  if (!(el instanceof HTMLInputElement))
    return
  el.focus()
  el.select()
}

export function scanCommitKey(key: string): boolean {
  return key === 'Enter' || key === 'NumpadEnter' || key === 'Tab'
}

/** A scanner is still sending the code. Digits only: letters stay in the field. */
export function scanBuffer(term: string): boolean {
  const value = (term ?? '').trim()
  if (!value || /\s/.test(value))
    return false
  return /^\d+$/.test(value)
}

/**
 * What a quiet burst does. One digit already landed in the field. A short run
 * is written there as the new value. A code stays out of that field.
 */
export function burstQuiet(buffer: string): 'leave' | 'release' | 'drop' {
  if (buffer.length < 2)
    return 'leave'
  if (looksLikeBarcode(buffer))
    return 'drop'
  return 'release'
}

export function burstWaitMs(length: number): number {
  return length >= 2 ? SCAN_SETTLE_MS : SCAN_KEY_GAP_MS
}

/**
 * One digit aimed at something other than the search field.
 * The first digit is left for that field. A second digit inside the wedge gap
 * is a scanner: take it, and put the field back to the value it had.
 */
export function nextScanDigit(
  buffer: string,
  gapMs: number,
  digit: string,
): { take: boolean; restore: boolean; buffer: string } {
  const continues = buffer.length > 0 && gapMs <= SCAN_KEY_GAP_MS
  if (!continues)
    return { take: false, restore: false, buffer: digit }
  return { take: true, restore: buffer.length === 1, buffer: buffer + digit }
}

export type SearchBurst = { count: number; fast: boolean; lastAt: number }

/**
 * Characters landing in the search box. A scanner keeps every gap inside
 * `gapLimit`, so the run stays fast. A pause is a person typing: the run
 * starts over and is not fast, so only Enter submits it.
 */
export function nextSearchBurst(state: SearchBurst, now: number, gapLimit = SCAN_KEY_GAP_MS): SearchBurst {
  const gap = state.count > 0 ? now - state.lastAt : Number.POSITIVE_INFINITY
  if (state.count > 0 && gap > gapLimit)
    return { count: 1, fast: false, lastAt: now }
  const count = state.count + 1
  return { count, fast: count >= 2, lastAt: now }
}

/** How long the search box must stay still before a scan is submitted. */
export const SEARCH_QUIET_MS = 200

/** A new run starts after a gap this long. A person typing is slower than this. */
export const SEARCH_RUN_GAP_MS = 180

export type ValueBurst = { start: number; last: number; events: number; added: number }

/**
 * One update of the search box. `added` is how many characters this update
 * put in. A pause longer than `gapLimit` starts a new run, so slow typing
 * never becomes one long scan.
 */
export function nextValueBurst(prev: ValueBurst | null, added: number, now: number, gapLimit = SEARCH_RUN_GAP_MS): ValueBurst {
  const gap = prev ? now - prev.last : Number.POSITIVE_INFINITY
  if (!prev || gap > gapLimit)
    return { start: now, last: now, events: 1, added }
  return { start: prev.start, last: now, events: prev.events + 1, added: prev.added + added }
}

/**
 * The quiet box holds a finished scan. A fast burst of keys, or one update
 * that dumped the whole code. A half code is not submitted: the caller only
 * asks after the box has been still, and the burst must cover the whole code.
 */
export function burstIsScan(burst: ValueBurst, code: string | null): boolean {
  if (!code || code.length < 6 || code.length > burst.added)
    return false
  if (burst.events === 1 && burst.added >= 8)
    return true
  if (burst.events < 6)
    return false
  const elapsed = burst.last - burst.start
  return elapsed <= (burst.events - 1) * 120
}

/**
 * A SKU the till grid does not list can still answer a scan (same rule as
 * Phuket): a variant child, or a row that is orderable / visible in POS.
 * `pos` is the v2 channel. Older rows only have `showPos`.
 */
export function posScanAllowed(product: {
  variantOfId?: string | null
  pos?: string | null
  showPos?: boolean
}): boolean {
  if (product.variantOfId)
    return true
  const pos = product.pos
  if (pos === 'invisible')
    return false
  if (pos === 'orderable' || pos === 'reserve' || pos === 'visible')
    return true
  return product.showPos !== false
}

export function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (!setter)
    return
  setter.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const SEARCH_FIELD_ID = 'search-options'

/**
 * Listens in the capture phase.
 * The search box keeps every character. A fast run submits itself once it
 * goes quiet, so a scanner needs no Enter. A slow run waits for Enter.
 * The quiet wait is what keeps a 6-digit prefix from being searched while
 * the rest of the code is still arriving.
 */
type OutsideRun = {
  digits: string
  start: number
  last: number
  el: HTMLInputElement | HTMLTextAreaElement | null
  previous: string | null
}

export class BarcodeWedge {
  private swallowUntil = 0
  private searchRun: ValueBurst | null = null
  private searchPrev = ''
  private searchTimer = 0
  private outside: OutsideRun | null = null
  private outsideTimer = 0

  constructor(private readonly onScan: (code: string) => void) { }

  handle(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing)
      return

    const target = event.target
    if (target instanceof Element && target.closest(`#${SEARCH_FIELD_ID}`)) {
      if (scanCommitKey(event.key) && performance.now() < this.swallowUntil) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }

    if (scanCommitKey(event.key)) {
      if (performance.now() < this.swallowUntil) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      if (!this.outside || !this.outsideIsScan(this.outside))
        return
      event.preventDefault()
      event.stopPropagation()
      this.finishOutside()
      return
    }

    if (event.key.length !== 1 || !/^\d$/.test(event.key))
      return

    this.noteOutsideDigit(event)
  }

  reset(): void {
    window.clearTimeout(this.outsideTimer)
    this.outsideTimer = 0
    this.outside = null
    this.clearSearchBurst()
  }

  dispose(): void {
    this.reset()
  }

  /**
   * The search box changed. A scanner dumps the code quickly, then the box
   * sits still. That submits the whole code. Slow typing does not.
   */
  noteSearchValue(value: string): void {
    const next = value ?? ''
    const now = performance.now()
    if (!next.trim() || next.length < this.searchPrev.length) {
      this.clearSearchBurst()
      this.searchPrev = next
      return
    }
    const added = next.length - this.searchPrev.length
    this.searchPrev = next
    this.searchRun = nextValueBurst(this.searchRun, added, now)
    this.armSearchSettle()
  }

  private armSearchSettle(): void {
    window.clearTimeout(this.searchTimer)
    const run = this.searchRun
    if (!run)
      return
    this.searchTimer = window.setTimeout(() => {
      this.searchTimer = 0
      if (this.searchRun !== run)
        return
      const el = document.getElementById(SEARCH_FIELD_ID)
      if (!(el instanceof HTMLInputElement))
        return
      const code = barcodeFromSearch(el.value)
      if (!burstIsScan(run, code))
        return
      this.clearSearchBurst()
      this.swallowUntil = performance.now() + 500
      this.onScan(code)
    }, SEARCH_QUIET_MS)
  }

  private clearSearchBurst(): void {
    window.clearTimeout(this.searchTimer)
    this.searchTimer = 0
    this.searchRun = null
    this.searchPrev = ''
  }

  /** Digits aimed at some other control. The same quiet rule as the search box. */
  private noteOutsideDigit(event: KeyboardEvent): void {
    const now = performance.now()
    if (this.outside && now - this.outside.last > SEARCH_RUN_GAP_MS)
      this.finishOutside()

    const field = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      ? event.target
      : null

    if (!this.outside) {
      this.outside = {
        digits: event.key,
        start: now,
        last: now,
        el: field,
        previous: field ? field.value : null,
      }
    } else {
      this.outside.digits += event.key
      this.outside.last = now
    }
    this.armOutsideSettle()
  }

  private armOutsideSettle(): void {
    window.clearTimeout(this.outsideTimer)
    const run = this.outside
    if (!run)
      return
    this.outsideTimer = window.setTimeout(() => {
      this.outsideTimer = 0
      if (this.outside !== run)
        return
      this.finishOutside()
    }, SEARCH_QUIET_MS)
  }

  private outsideIsScan(run: OutsideRun): boolean {
    return burstIsScan({
      start: run.start,
      last: run.last,
      events: run.digits.length,
      added: run.digits.length,
    }, run.digits)
  }

  /**
   * The run is over. A finished scan is taken out of whatever had the cursor
   * and looked up. A short or slow run stays where it was typed.
   */
  private finishOutside(): void {
    window.clearTimeout(this.outsideTimer)
    this.outsideTimer = 0
    const run = this.outside
    this.outside = null
    if (!run || !this.outsideIsScan(run))
      return
    if (run.el && run.previous !== null)
      setInputValue(run.el, run.previous)
    this.swallowUntil = performance.now() + 500
    this.onScan(run.digits)
  }
}
