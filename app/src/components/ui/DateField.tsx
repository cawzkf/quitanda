import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  Button,
  Calendar,
  CalendarCell,
  CalendarGrid,
  DateInput,
  DatePicker,
  DateSegment,
  Dialog,
  Group,
  Heading,
  I18nProvider,
  Label,
  Popover,
  Text,
} from 'react-aria-components'
import { parseDate, type CalendarDate } from '@internationalized/date'

const parse = (value?: string | null) => {
  try {
    return value ? parseDate(value) : null
  } catch {
    return null
  }
}

/**
 * The app's date picker: typed day/month/year segments plus a calendar popover. With `name` it
 * submits an ISO date (YYYY-MM-DD) in forms, like a native date input.
 */
export function DateField({
  label,
  name,
  value,
  defaultValue,
  onChange,
  required,
  min = '1900-01-01',
  max = '2200-12-31',
  hint,
  isDisabled,
}: {
  label: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  required?: boolean
  min?: string
  max?: string
  hint?: string
  isDisabled?: boolean
}) {
  return (
    <I18nProvider locale="pt-BR">
      <DatePicker<CalendarDate>
        className="field date-field"
        name={name}
        value={value === undefined ? undefined : parse(value)}
        defaultValue={parse(defaultValue)}
        onChange={(date) => onChange?.(date ? date.toString() : '')}
        isRequired={required}
        isDisabled={isDisabled}
        minValue={parse(min) ?? undefined}
        maxValue={parse(max) ?? undefined}
        shouldForceLeadingZeros
      >
        <Label>{label}</Label>
        <Group className="date-group">
          <DateInput className="date-input">
            {(segment) => <DateSegment segment={segment} className="date-segment" />}
          </DateInput>
          <Button className="date-trigger" aria-label="Abrir calendário">
            <CalendarDays size={17} strokeWidth={1.8} />
          </Button>
        </Group>
        {hint && <Text slot="description">{hint}</Text>}
        <Popover className="date-popover" placement="bottom end">
          <Dialog className="date-dialog" aria-label={label}>
            <Calendar className="date-calendar">
              <header>
                <Button slot="previous" aria-label="Mês anterior">
                  <ChevronLeft size={18} />
                </Button>
                <Heading />
                <Button slot="next" aria-label="Próximo mês">
                  <ChevronRight size={18} />
                </Button>
              </header>
              <CalendarGrid>
                {(date) => <CalendarCell date={date} className="date-cell" />}
              </CalendarGrid>
            </Calendar>
          </Dialog>
        </Popover>
      </DatePicker>
    </I18nProvider>
  )
}
