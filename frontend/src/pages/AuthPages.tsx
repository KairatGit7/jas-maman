import { useEffect, useId, useRef, useState, type FormEvent, type HTMLInputTypeAttribute } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { ApiError } from '../api/errors'
import { isDemo } from '../api/client'
import { Loading, Notice, Retry, TeacherLoadingTip } from '../components/Feedback'
import { TalapLink } from '../components/TalapLink'
import { homeFor, useSession } from '../features/auth/session'
import { cleanRegistration, registrationErrors, type RegisterForm } from '../features/auth/validation'
import { errorMessage, useText, type Message } from '../i18n/preferences'
import { AuthLayout } from '../layouts/AuthLayout'
import { authService } from '../services/auth'

function Field({ label, error, hint, type = 'text', ...props }: {
  label: Message; error?: string; hint?: Message; type?: HTMLInputTypeAttribute; name: string;
  autoComplete: string; maxLength?: number; placeholder?: string; defaultValue?: string;
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const { t } = useText()
  return <div className="field">
    <label htmlFor={id}>{t(label)}</label>
    <div className={`input-wrap ${error ? 'invalid' : ''}`}>
      <input id={id} type={visible ? 'text' : type} required aria-invalid={!!error}
        aria-describedby={error ? `${id}-error${hint ? ` ${id}-hint` : ''}` : hint ? `${id}-hint` : undefined} {...props} />
      {type === 'password' && <button type="button" className="icon-button reveal" onClick={() => setVisible(!visible)}
        aria-label={t(visible ? 'hide' : 'show')} title={t(visible ? 'hide' : 'show')}>
        {visible ? <EyeOff /> : <Eye />}
      </button>}
    </div>
    {error && <p className="field-error" id={id + '-error'}>{error}</p>}
    {hint && <p className="field-hint" id={id + '-hint'}>{t(hint)}</p>}
  </div>
}

const isFieldCode = (value: string): value is Message => [
  'required', 'nameFormat', 'emailFormat', 'usernameFormat', 'passwordFormat', 'emailTaken', 'usernameTaken', 'mismatch', 'tooLong',
].includes(value)

export function AuthPage({ register = false }: { register?: boolean }) {
  const session = useSession()
  const { hash } = useLocation()
  if (new URLSearchParams(hash.slice(1)).has('reset')) {
    return <Navigate to={{ pathname: '/reset-password', hash }} replace />
  }
  if (session.user) return <Navigate to={homeFor(session.user)} replace />
  return <AuthLayout>
    {session.phase === 'checking' ? <Loading showTip /> :
      <AuthForm key={register ? 'register' : 'login'} register={register} />}
  </AuthLayout>
}

export function PasswordRecoveryPage() {
  const { t } = useText()
  const { hash, pathname } = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('reset') ?? '')
  const [done, setDone] = useState(false)
  const [problem, setProblem] = useState<Message>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  useEffect(() => {
    if (hash) void navigate(pathname, { replace: true })
  }, [hash, navigate, pathname])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password') ?? '')
    if (token && (!password.trim() || [...password].length < 6 || [...password].length > 128)) {
      setProblem('passwordFormat')
      return
    }
    lock.current = true
    setBusy(true)
    setProblem(undefined)
    try {
      if (token) await authService.resetPassword(token, password)
      else await authService.recoverPassword(String(fields.get('email') ?? '').trim())
      setDone(true)
    } catch (error) {
      setProblem(token && error instanceof ApiError && error.status === 400 ? 'passwordLinkInvalid' : errorMessage(error))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <AuthLayout><section className="auth-form">
    <Link className="back-link" to="/"><ArrowLeft />{t('backLogin')}</Link>
    <div className="auth-heading"><h1>{t(token ? 'newPassword' : 'recoverPassword')}</h1></div>
    {problem && <Notice>{t(problem)}</Notice>}
    {done ? <Notice tone="success">{t(token ? 'passwordChanged' : 'passwordLinkSent')}</Notice> :
      <form className="fields" onSubmit={event => void submit(event)} aria-busy={busy}>
        {token ? <Field label="password" name="password" type="password" autoComplete="new-password" hint="passwordRule" /> :
          <Field label="email" name="email" type="email" autoComplete="email" maxLength={254} />}
        <button className="button primary auth-submit" type="submit" disabled={busy}>
          {t(busy ? 'saving' : token ? 'changePassword' : 'sendPasswordLink')}
        </button>
      </form>}
  </section></AuthLayout>
}

function AuthForm({ register }: { register: boolean }) {
  const { t } = useText()
  const session = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<Message>()
  const success = location.state?.registered === true
  const local = (name: string) => {
    const value = errors[name]
    return value ? t(isFieldCode(value) ? value : 'invalidData') : undefined
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    const form = event.currentTarget
    const data = new FormData(form)
    const get = (key: string) => String(data.get(key) ?? '')
    const login = { identifier: get('identifier').trim(), password: get('password') }
    const registration: RegisterForm = {
      fullName: get('fullName'), email: get('email'), username: get('username'), password: get('password'), confirm: get('confirm'),
    }
    const validation: Record<string, string> = register ? {
      ...registrationErrors(registration),
      confirm: !registration.confirm ? 'required' : registration.confirm !== registration.password ? 'mismatch' : '',
    } : {
      identifier: !login.identifier ? 'required' : login.identifier.length > 254 ? 'tooLong' : '',
      password: !login.password ? 'required' : login.password.length > 128 ? 'tooLong' : '',
    }
    setNotice(undefined)
    setErrors(validation)
    const invalid = Object.entries(validation).find(([, value]) => value)
    if (invalid) {
      const field = form.elements.namedItem(invalid[0])
      if (field instanceof HTMLElement) field.focus()
      return
    }
    lock.current = true
    setBusy(true)
    try {
      if (register) {
        await authService.register(cleanRegistration(registration))
        void navigate('/', { replace: true, state: { registered: true, identifier: cleanRegistration(registration).username } })
      } else {
        await session.login(login)
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 422)) {
        const allowed = register ? ['fullName', 'email', 'username', 'password'] : ['identifier', 'password']
        const fields = Object.fromEntries(Object.entries(error.fields).filter(([field, code]) => allowed.includes(field) && typeof code === 'string'))
        if (Object.keys(fields).length) {
          setErrors(fields)
          requestAnimationFrame(() => {
            const field = form.elements.namedItem(Object.keys(fields)[0])
            if (field instanceof HTMLElement) field.focus()
          })
        } else setNotice(errorMessage(error, register ? undefined : 'login'))
      } else setNotice(errorMessage(error, register ? undefined : 'login'))
    } finally { lock.current = false; setBusy(false) }
  }
  return <section className="auth-form">
    {register && <Link className="back-link" to="/"><ArrowLeft />{t('backLogin')}</Link>}
    <div className="auth-heading"><h1>{t(register ? 'create' : 'signIn')}</h1><p>{t(register ? 'registerHelp' : 'loginHelp')}</p></div>
    {!register && success && <Notice tone="success">{t('registered')}</Notice>}
    {session.phase === 'error' && session.notice && <Retry message={t(session.notice)} retry={session.check} />}
    {!register && session.phase === 'guest' && session.notice && !notice && <Notice>{t(session.notice)}</Notice>}
    {notice && <Notice>{t(notice)}</Notice>}
    <form noValidate className="fields" onSubmit={event => void submit(event)} aria-busy={busy} onChange={event => {
      if (event.target instanceof HTMLInputElement) {
        const name = event.target.name
        setErrors(previous => ({ ...previous, [name]: '' }))
        setNotice(undefined)
      }
    }}>
      {register ? <>
        <Field label="fullName" name="fullName" autoComplete="name" maxLength={120} error={local('fullName')} />
        <Field label="email" name="email" type="email" autoComplete="email" maxLength={254} error={local('email')} />
        <Field label="username" name="username" autoComplete="username" maxLength={32} error={local('username')} />
      </> : <Field label="identifier" name="identifier" autoComplete="username" maxLength={254} error={local('identifier')}
        placeholder={t('identifierHint')} defaultValue={typeof location.state?.identifier === 'string' ? location.state.identifier : undefined} />}
      <Field label="password" name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
        error={local('password')} placeholder={register ? undefined : t('passwordHint')} hint={register ? 'passwordRule' : undefined} />
      {register && <Field label="confirm" name="confirm" type="password" autoComplete="new-password" error={local('confirm')} />}
      <button className="button primary auth-submit" disabled={busy} type="submit">
        <span>{t(busy ? register ? 'saving' : 'signingIn' : register ? 'register' : 'login')}</span><ArrowRight />
      </button>
    </form>
    {busy && !register && <TeacherLoadingTip />}
    {!register && !isDemo && <Link className="text-link" to="/reset-password">{t('forgotPassword')}</Link>}
    <div className="auth-switch"><span>{t(register ? 'hasAccount' : 'noAccount')}</span><Link to={register ? '/' : '/register'}>{t(register ? 'login' : 'register')}</Link></div>
    {!register && <div className="quick-links auth-resource"><TalapLink /></div>}
  </section>
}
