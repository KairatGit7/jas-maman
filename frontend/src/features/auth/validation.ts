import type { RegisterInput } from '../../types/api'

export type RegisterForm = RegisterInput & { confirm: string }
export const cleanRegistration = ({ fullName, email, username, password }: RegisterInput): RegisterInput =>
  ({ fullName: fullName.trim().replace(/\s+/g, ' '), email: email.trim().toLowerCase(), username: username.trim().toLowerCase(), password })

export function registrationErrors(input: RegisterInput) {
  const { fullName, email, username, password } = cleanRegistration(input)
  return {
    fullName: !fullName ? 'required' : fullName.length > 120 || !/^\p{L}[\p{L}\p{M}'’-]*(?: \p{L}[\p{L}\p{M}'’-]*)+$/u.test(fullName) ? 'nameFormat' : '',
    email: !email ? 'required' : email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'emailFormat' : '',
    username: !username ? 'required' : !/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username) ? 'usernameFormat' : '',
    password: !password ? 'required' : password.length < 12 || password.length > 128 ||
      !/\p{L}/u.test(password) || !/[0-9]/.test(password) || !/[^\p{L}\p{M}\p{N}\s]/u.test(password) ? 'passwordFormat' : '',
  }
}
