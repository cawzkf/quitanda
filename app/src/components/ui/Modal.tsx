import { X } from 'lucide-react'
import { Dialog, Heading, Modal as AriaModal, ModalOverlay } from 'react-aria-components'
import type { ReactNode } from 'react'
import { Button } from './Button'

export function Modal({
  title,
  children,
  onClose,
  wide = false,
  panel = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  panel?: boolean
}) {
  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      className={`modal-overlay ${panel ? 'panel-overlay' : ''}`}
    >
      <AriaModal className={`modal ${wide ? 'modal-wide' : ''} ${panel ? 'side-panel' : ''}`}>
        <Dialog className="outline-none">
          <div className="modal-title">
            <Heading slot="title">{title}</Heading>
            <Button variant="ghost" aria-label="Fechar" onPress={onClose}>
              {panel ? <span className="text-xs">Esc</span> : <X size={20} aria-hidden="true" />}
            </Button>
          </div>
          {children}
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  )
}
