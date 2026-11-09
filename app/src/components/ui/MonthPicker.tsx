import { useState, type ReactNode } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components'

const months = Array.from({ length: 12 }, (_, index) =>
  new Date(Date.UTC(2026, index, 1))
    .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
    .replace('.', ''),
)
const thisMonth = () => new Date().toISOString().slice(0, 7)

/** Month chooser in the same popover style as the date picker; value and onChange use YYYY-MM. */
export function MonthPicker({
  value,
  onChange,
  label,
  className,
  children,
  min = '1900-01',
  max = '2200-12',
}: {
  value: string
  onChange: (value: string) => void
  label: string
  className?: string
  children: ReactNode
  min?: string
  max?: string
}) {
  const [year, setYear] = useState(Number(value.slice(0, 4)))
  const current = thisMonth()
  return (
    <DialogTrigger onOpenChange={(open) => open && setYear(Number(value.slice(0, 4)))}>
      <Button className={className} aria-label={label}>
        {children}
      </Button>
      <Popover className="date-popover" placement="bottom start">
        <Dialog className="date-dialog month-dialog" aria-label={label}>
          {({ close }) => (
            <>
              <header>
                <Button
                  aria-label="Ano anterior"
                  isDisabled={year <= Number(min.slice(0, 4))}
                  onPress={() => setYear(year - 1)}
                >
                  <ChevronLeft size={18} />
                </Button>
                <h2>{year}</h2>
                <Button
                  aria-label="Próximo ano"
                  isDisabled={year >= Number(max.slice(0, 4))}
                  onPress={() => setYear(year + 1)}
                >
                  <ChevronRight size={18} />
                </Button>
              </header>
              <div className="month-grid">
                {months.map((name, index) => {
                  const month = `${year}-${String(index + 1).padStart(2, '0')}`
                  return (
                    <Button
                      key={month}
                      className="date-cell month-cell"
                      data-selected={month === value || undefined}
                      data-today={month === current || undefined}
                      isDisabled={month < min || month > max}
                      onPress={() => {
                        onChange(month)
                        close()
                      }}
                    >
                      {name}
                    </Button>
                  )
                })}
              </div>
            </>
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  )
}

/** Form-style month field: looks like the date field and opens the month chooser. */
export function MonthField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const text = new Date(`${value}-01T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return (
    <div className="field date-field">
      <span>{label}</span>
      <MonthPicker
        value={value}
        onChange={onChange}
        label={label}
        className="date-group month-field"
      >
        <span className="date-input">{text}</span>
        <CalendarDays size={17} strokeWidth={1.8} className="month-field-icon" />
      </MonthPicker>
    </div>
  )
}
