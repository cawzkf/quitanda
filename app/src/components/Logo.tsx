export function Logo({ size = 26 }: { size?: number }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img src="/figma/logo.svg" width="26" height="26" alt="" />
    </span>
  )
}
