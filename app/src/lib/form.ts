export const value = (form: FormData, key: string) => String(form.get(key) ?? '')
