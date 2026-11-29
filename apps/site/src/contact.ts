// Contact page: picking a topic sets the form and the advice above it; the form sends to POST /res/contact.
import './main'
import { sendContact, type Topic } from './send'

const HINTS: Record<Topic, [string, string]> = {
  missed: ['A missed pickup', 'Already registered? <a href="/login">Log in and report it</a> instead. It goes to the same office, and you can follow the reply on your dashboard.'],
  bin: ['My bin or label', 'Registered households can report a broken bin or a torn label from the dashboard with a photo. <a href="/login">Log in to report it</a>.'],
  register: ['Registering', 'Most questions are answered on <a href="/how-it-works/">How it works</a>. Still stuck? Tell us your street and what happened.'],
  other: ['Something else', 'Ideas, partnerships or press. Tell us who you are and we’ll get back to you.'],
}
const FIELDS = ['name', 'email', 'phone', 'message'] as const

const form = document.querySelector<HTMLFormElement>('[data-form]')
const sel = document.querySelector<HTMLSelectElement>('[data-topic-select]')
const opts = [...document.querySelectorAll<HTMLButtonElement>('.opt')]
if (form && sel) {
  const title = document.querySelector<HTMLElement>('[data-hint-title]')!
  const hint = document.querySelector<HTMLElement>('[data-hint]')!
  const sent = document.querySelector<HTMLElement>('[data-sent]')!
  const errBox = form.querySelector<HTMLElement>('[data-error]')!
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!
  const btnText = btn.querySelector<HTMLElement>('[data-label]')!
  const input = (n: string) => form.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement

  const pick = (t: Topic) => {
    opts.forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.topic === t)))
    sel.value = t
    title.textContent = HINTS[t][0]
    hint.innerHTML = HINTS[t][1]
  }
  opts.forEach((o) => o.addEventListener('click', () => pick(o.dataset.topic as Topic)))
  sel.addEventListener('change', () => pick(sel.value as Topic))

  const hideFieldError = (f: string) => {
    input(f).removeAttribute('aria-invalid')
    const p = document.getElementById(`err-${f}`)!
    p.hidden = true
    p.textContent = ''
  }
  const clearErrors = () => {
    errBox.hidden = true
    FIELDS.forEach(hideFieldError)
  }
  /** Shows the text under its field; false when the form has no such field */
  const fieldError = (f: string, text: string) => {
    const p = document.getElementById(`err-${f}`)
    if (!p) return false
    p.textContent = text
    p.hidden = false
    input(f).setAttribute('aria-invalid', 'true')
    input(f).focus()
    return true
  }
  FIELDS.forEach((f) => input(f).addEventListener('input', () => hideFieldError(f)))

  // The checks the browser can do before sending, in the same words as the server
  const localCheck = (): [string, string] | null => {
    if (input('name').value.trim().length < 2) return ['name', 'Enter your name']
    const email = input('email') as HTMLInputElement
    if (!email.value.trim() || email.validity.typeMismatch) return ['email', 'Enter a valid email address']
    if (input('message').value.trim().length < 10) return ['message', 'Tell us a little more (at least 10 letters)']
    return null
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (btn.disabled) return
    clearErrors()
    sent.hidden = true
    const bad = localCheck()
    if (bad) {
      fieldError(bad[0], bad[1])
      return
    }
    btn.disabled = true
    btnText.textContent = 'Sending…'
    const r = await sendContact({
      name: input('name').value,
      email: input('email').value,
      phone: input('phone').value,
      topic: sel.value as Topic,
      message: input('message').value,
      website: input('website').value,
    })
    btn.disabled = false
    btnText.textContent = 'Send message'
    if (r.kind === 'sent') {
      const topic = sel.value as Topic
      form.reset()
      pick(topic)
      sent.hidden = false
      sent.focus()
    } else if (!(r.kind === 'field' && fieldError(r.field, r.text))) {
      // Anything else: the message text stays in the form so nothing is lost
      errBox.textContent = r.text
      errBox.hidden = false
    }
  })
}
