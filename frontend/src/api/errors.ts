export class ApiError extends Error {
  constructor(public status: number, public code = '', public fields: Record<string, string> = {}) {
    super('API error')
  }
}
