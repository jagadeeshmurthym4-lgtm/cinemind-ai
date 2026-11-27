import { useEffect, useId, useRef, useState } from 'react'
import { BookOpen, CircleHelp, X } from 'lucide-react'

interface HelpTipProps {
  label: string
  children: string
}

export function HelpTip({ label, children }: HelpTipProps) {
  const [open, setOpen] = useState(false)
  const tipId = useId()

  return (
    <span className={`help-tip-wrap ${open ? 'open' : ''}`}>
      <button
        type="button"
        className="help-tip-button"
        aria-label={`Help: ${label}`}
        aria-expanded={open}
        aria-describedby={tipId}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
      >
        <CircleHelp size={15} />
      </button>
      <span className="help-tip-popover" id={tipId} role="tooltip">{children}</span>
    </span>
  )
}

const guideSteps = [
  ['Create a screenplay', 'Choose Create Screenplay and describe your idea in everyday language.'],
  ['Generate a story', 'Pick a genre, tone, language and length, then ask CineMind to build a story plan.'],
  ['Generate scenes', 'Review the plan, describe the next scene and generate it for review.'],
  ['Edit your screenplay', 'Open the editor to shape scenes and dialogue. Your edits save automatically.'],
  ['Analyse your screenplay', 'Choose Analyse Screenplay to get story feedback. Analysis never changes your draft.'],
  ['Export the final screenplay', 'In the editor, choose Export and select PDF, DOCX, Fountain, Final Draft or TXT.'],
]

interface GuideModalProps {
  onClose: () => void
  onStart: () => void
}

export function WelcomeGuide({ onClose, onStart }: GuideModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.querySelector<HTMLButtonElement>('button')?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <div className="guide-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="guide-dialog" role="dialog" aria-modal="true" aria-labelledby="welcome-guide-title" ref={dialogRef}>
        <button className="guide-close" aria-label="Close welcome guide" onClick={onClose}><X size={18} /></button>
        <div className="guide-icon"><BookOpen size={22} /></div>
        <p className="eyebrow">WELCOME TO CINEMIND AI</p>
        <h2 id="welcome-guide-title">A simple path from idea to screenplay</h2>
        <p className="guide-intro">You are always in control. AI suggestions are optional, and your screenplay is never changed without your action.</p>
        <ol className="guide-step-list">
          {guideSteps.map(([title, description]) => <li key={title}><span>{title}</span><p>{description}</p></li>)}
        </ol>
        <div className="guide-actions">
          <button className="secondary" onClick={onClose}>Skip for now</button>
          <button className="primary" onClick={onStart}>Create a screenplay</button>
        </div>
      </section>
    </div>
  )
}

export function HelpCentre({ onCreate, onAnalyse, onOpenLibrary, onWelcome }: { onCreate: () => void; onAnalyse: () => void; onOpenLibrary: () => void; onWelcome: () => void }) {
  const items = [
    ['Getting started', 'Start on Home. Choose a task, or open a recent screenplay to continue.'],
    ['Creating a screenplay', 'Enter your idea, set the genre and tone, then generate a story plan.'],
    ['Using AI Screenplay Writer', 'Review and edit the story plan before generating scenes one at a time.'],
    ['Editing screenplays', 'Select a screenplay block to edit it. Autosave status appears in the editor toolbar.'],
    ['Understanding analysis', 'Findings are suggestions based on your script, not automatic changes. Review each one in context.'],
    ['Using Scene Doctor', 'Open a screenplay, choose a scene, and run an analysis to receive scene-specific notes.'],
    ['Exporting screenplays', 'Open a screenplay in the editor and select an export format from the toolbar.'],
  ]

  return (
    <div className="page help-centre">
      <div className="page-heading"><div><p className="eyebrow">HELP & GUIDES</p><h1>How can we help?</h1><p>Short guides for the main things you can do in CineMind AI.</p></div></div>
      <div className="help-centre-actions">
        <button className="primary" onClick={onCreate}>Create a screenplay</button>
        <button className="secondary" onClick={onAnalyse}>Analyse a screenplay</button>
        <button className="secondary" onClick={onOpenLibrary}>Open my screenplays</button>
        <button className="secondary" onClick={onWelcome}>Show the welcome guide</button>
      </div>
      <div className="help-topic-list">{items.map(([title, description]) => <details className="help-topic" key={title}><summary>{title}</summary><p>{description}</p></details>)}</div>
    </div>
  )
}

export function GuidePanel({ title, children }: { title: string; children: string }) {
  return <aside className="guide-panel"><BookOpen size={17} /><div><strong>{title}</strong><p>{children}</p></div></aside>
}
