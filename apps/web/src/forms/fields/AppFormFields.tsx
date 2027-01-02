import {
  Combobox,
  Group,
  NumberInput,
  Stack,
  Switch,
  TagsInput,
  TextInput,
  Textarea,
  useCombobox
} from '@mantine/core'
import { useState, type ReactNode } from 'react'
import RichTextEditor, { DeferredRichTextEditor } from '#ui/primitives/RichTextEditor'
import { AppMultiSelect, AppSelect } from '#ui/primitives/Select'
import * as inputStyles from '#ui/primitives/Select/Select.css'
import { useFieldContext } from '../app-form/AppForm.context'
import {
  getFieldError,
  toInputValue,
  uniqueSelectOptions,
  type SelectOption
} from '../utils/formUtils'

type AppFieldProps = {
  'aria-label'?: string
  label?: string
  description?: ReactNode
  error?: ReactNode
  placeholder?: string
  required?: boolean
  readOnly?: boolean
  maximum?: number
  maximumLength?: number
  minimum?: number
}

type AppSelectFieldProps = AppFieldProps & {
  data: SelectOption[]
}

type AppStructuralFieldProps<TValue> = {
  /** A change is being checked. The control keeps its focus: losing it would validate the old value. */
  changePending?: boolean
  onChangeRequest?: (value: TValue, commit: () => void) => void
}

type AppFieldRichTextProps = AppFieldProps & {
  className?: string
  deferActivation?: boolean
}

const fieldClassNames = {
  root: inputStyles.root,
  label: inputStyles.label,
  description: inputStyles.description,
  required: inputStyles.required,
  input: inputStyles.input
}

const pillsFieldClassNames = {
  ...fieldClassNames,
  pill: inputStyles.pill,
  pillsList: inputStyles.pillsList,
  inputField: inputStyles.inputField
}

export function TextField({
  'aria-label': ariaLabel,
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  maximumLength
}: AppFieldProps) {
  const field = useFieldContext<string>()

  return (
    <TextInput
      label={label}
      aria-label={ariaLabel}
      description={description}
      placeholder={placeholder}
      required={required}
      name={field.name}
      value={toInputValue(field.state.value)}
      error={error ?? getFieldError(field)}
      readOnly={readOnly}
      maxLength={maximumLength}
      classNames={fieldClassNames}
      onBlur={field.handleBlur}
      onChange={(event) => {
        if (!readOnly) field.handleChange(event.currentTarget.value)
      }}
    />
  )
}

export function TextareaField({
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  maximumLength
}: AppFieldProps) {
  const field = useFieldContext<string>()

  return (
    <Textarea
      autosize
      minRows={4}
      label={label}
      description={description}
      placeholder={placeholder}
      required={required}
      name={field.name}
      value={toInputValue(field.state.value)}
      error={error ?? getFieldError(field)}
      readOnly={readOnly}
      maxLength={maximumLength}
      classNames={fieldClassNames}
      onBlur={field.handleBlur}
      onChange={(event) => {
        if (!readOnly) field.handleChange(event.currentTarget.value)
      }}
    />
  )
}

export function NumberField({
  'aria-label': ariaLabel,
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  maximum,
  minimum
}: AppFieldProps) {
  const field = useFieldContext<number | undefined>()

  return (
    <NumberInput
      hideControls
      label={label}
      aria-label={ariaLabel}
      description={description}
      placeholder={placeholder}
      required={required}
      name={field.name}
      value={field.state.value}
      error={error ?? getFieldError(field)}
      readOnly={readOnly}
      max={maximum}
      min={minimum}
      classNames={fieldClassNames}
      onBlur={field.handleBlur}
      onChange={(value) => {
        if (!readOnly) field.handleChange(typeof value === 'number' ? value : undefined)
      }}
    />
  )
}

export function ToggleField({
  'aria-label': ariaLabel,
  label,
  description,
  error,
  required,
  readOnly,
  changePending,
  onChangeRequest
}: AppFieldProps & AppStructuralFieldProps<boolean>) {
  const field = useFieldContext<boolean | undefined>()

  return (
    <Switch
      label={label}
      aria-label={ariaLabel}
      description={description}
      required={required}
      name={field.name}
      checked={field.state.value ?? false}
      error={error ?? getFieldError(field)}
      disabled={readOnly}
      onBlur={field.handleBlur}
      onChange={(event) => {
        if (readOnly || changePending) return
        const value = event.currentTarget.checked
        const commit = () => field.handleChange(value)
        if (onChangeRequest) {
          onChangeRequest(value, commit)
        } else {
          commit()
        }
      }}
    />
  )
}

export function SelectField({
  'aria-label': ariaLabel,
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  data,
  blankMeans,
  changePending,
  onChangeRequest
}: AppSelectFieldProps &
  AppStructuralFieldProps<string | undefined> & {
    /** A stored value that reads as blank; a control that has one can be cleared. */
    blankMeans?: string
  }) {
  const field = useFieldContext<string | undefined>()

  return (
    <AppSelect
      label={label}
      aria-label={ariaLabel}
      description={description}
      placeholder={placeholder}
      required={required}
      data={uniqueSelectOptions(data)}
      name={field.name}
      value={field.state.value === blankMeans ? null : (field.state.value ?? null)}
      clearable={blankMeans !== undefined && !readOnly}
      error={error ?? getFieldError(field)}
      readOnly={readOnly || changePending}
      disabled={readOnly}
      onBlur={field.handleBlur}
      onChange={(value) => {
        if (readOnly || changePending) return
        const nextValue = value ?? undefined
        const commit = () => field.handleChange(nextValue)
        if (onChangeRequest) {
          onChangeRequest(nextValue, commit)
        } else {
          commit()
        }
      }}
    />
  )
}

/**
 * A number the System fills in and the author may replace. Blank shows a lone option, which is never
 * stored; several are offered and the author must give a value.
 */
export function OverridableNumberField({
  label,
  description,
  error,
  required,
  readOnly,
  maximum,
  minimum,
  data
}: AppSelectFieldProps) {
  const field = useFieldContext<number | undefined>()
  const combobox = useCombobox()
  const [isCleared, setIsCleared] = useState(false)
  const offers = data.length > 1 && !readOnly
  const filledIn = data.length === 1 ? Number(data[0]!.value) : undefined
  // While its text is deleted the input stays empty, so another amount can be typed.
  const shown = field.state.value ?? (isCleared ? undefined : filledIn)

  return (
    <Combobox
      store={combobox}
      disabled={!offers}
      onOptionSubmit={(value) => {
        field.handleChange(Number(value))
        combobox.closeDropdown()
      }}
    >
      <Combobox.Target withAriaAttributes={offers} withKeyboardNavigation={offers}>
        <NumberInput
          hideControls
          allowDecimal={false}
          thousandSeparator=','
          role={offers ? 'combobox' : undefined}
          label={label}
          description={description}
          required={required}
          name={field.name}
          value={shown ?? ''}
          error={error ?? getFieldError(field)}
          readOnly={readOnly}
          max={maximum}
          min={minimum}
          classNames={fieldClassNames}
          onClick={() => combobox.openDropdown()}
          onFocus={() => combobox.openDropdown()}
          onBlur={() => {
            combobox.closeDropdown()
            setIsCleared(false)
            field.handleBlur()
          }}
          onChange={(value) => {
            if (readOnly || value === (shown ?? '')) return
            const next = typeof value === 'number' ? value : undefined
            setIsCleared(next === undefined)
            field.handleChange(next === filledIn ? undefined : next)
          }}
        />
      </Combobox.Target>
      <Combobox.Dropdown className={inputStyles.dropdown}>
        <Combobox.Options aria-label={label}>
          {data.map(({ value, label }) => (
            <Combobox.Option key={value} value={value} className={inputStyles.option}>
              {label}
            </Combobox.Option>
          ))}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  )
}

export function NumberSelectField({
  'aria-label': ariaLabel,
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  data,
  changePending,
  onChangeRequest
}: AppSelectFieldProps & AppStructuralFieldProps<number | undefined>) {
  const field = useFieldContext<number | undefined>()

  return (
    <AppSelect
      label={label}
      aria-label={ariaLabel}
      description={description}
      placeholder={placeholder}
      required={required}
      data={uniqueSelectOptions(data)}
      name={field.name}
      value={field.state.value === undefined ? null : String(field.state.value)}
      error={error ?? getFieldError(field)}
      readOnly={readOnly || changePending}
      disabled={readOnly}
      onBlur={field.handleBlur}
      onChange={(value) => {
        if (readOnly || changePending) return
        const nextValue = value === null ? undefined : Number(value)
        const commit = () => field.handleChange(nextValue)
        if (onChangeRequest) {
          onChangeRequest(nextValue, commit)
        } else {
          commit()
        }
      }}
    />
  )
}

export function MultiSelectField({
  label,
  description,
  error,
  placeholder,
  required,
  readOnly,
  data,
  changePending,
  onChangeRequest
}: AppSelectFieldProps & AppStructuralFieldProps<string[]>) {
  const field = useFieldContext<string[] | undefined>()

  return (
    <AppMultiSelect
      label={label}
      description={description}
      placeholder={placeholder}
      required={required}
      data={uniqueSelectOptions(data)}
      name={field.name}
      value={field.state.value ?? []}
      error={error ?? getFieldError(field)}
      readOnly={readOnly || changePending}
      disabled={readOnly}
      onBlur={field.handleBlur}
      onChange={(value) => {
        if (readOnly || changePending) return
        const commit = () => field.handleChange(value)
        if (onChangeRequest) {
          onChangeRequest(value, commit)
        } else {
          commit()
        }
      }}
    />
  )
}

export function TagsField({
  label,
  description,
  error,
  placeholder,
  required,
  readOnly
}: AppFieldProps) {
  const field = useFieldContext<string[] | undefined>()

  return (
    <TagsInput
      label={label}
      description={description}
      placeholder={placeholder}
      required={required}
      name={field.name}
      value={field.state.value ?? []}
      error={error ?? getFieldError(field)}
      readOnly={readOnly}
      classNames={pillsFieldClassNames}
      onBlur={field.handleBlur}
      onChange={(value) => {
        if (!readOnly) field.handleChange(value)
      }}
    />
  )
}

export function RichTextField({
  label,
  error,
  placeholder,
  required,
  readOnly,
  className,
  deferActivation,
  maximumLength
}: AppFieldRichTextProps) {
  const field = useFieldContext<string>()
  const Editor = deferActivation ? DeferredRichTextEditor : RichTextEditor

  return (
    <Editor
      label={label}
      error={error ?? getFieldError(field)}
      name={field.name}
      placeholder={placeholder}
      className={className}
      required={required}
      value={toInputValue(field.state.value)}
      readOnly={readOnly}
      maximumLength={maximumLength}
      onBlur={() => field.handleBlur()}
      onChange={(value) => {
        if (!readOnly) field.handleChange(value)
      }}
    />
  )
}

export function FormActions({ children }: { children: ReactNode }) {
  return <Group justify='flex-end'>{children}</Group>
}

export function FormStack({ children }: { children: ReactNode }) {
  return <Stack gap='md'>{children}</Stack>
}
