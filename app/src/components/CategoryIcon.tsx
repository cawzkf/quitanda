import {
  ArrowDownLeft,
  ArrowLeftRight,
  Car,
  CircleHelp,
  GraduationCap,
  HeartPulse,
  House,
  PiggyBank,
  Repeat2,
  Scissors,
  ShoppingCart,
  Sparkles,
  Utensils,
  Wallet,
} from 'lucide-react'

const icons = {
  Mercado: ShoppingCart,
  Moradia: House,
  Transporte: Car,
  Restaurantes: Utensils,
  Assinaturas: Repeat2,
  Saúde: HeartPulse,
  Estética: Scissors,
  Lazer: Sparkles,
  Educação: GraduationCap,
  Dívidas: Wallet,
  Investimentos: PiggyBank,
  'Movimentação interna': ArrowLeftRight,
  Salário: ArrowDownLeft,
}
export function CategoryIcon({ category }: { category: string }) {
  const Icon = icons[category as keyof typeof icons] ?? CircleHelp
  return (
    <span className="spending-category-icon" aria-hidden="true">
      <Icon size={20} strokeWidth={1.7} />
    </span>
  )
}
