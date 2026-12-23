import type { LucideIcon } from 'lucide-react'
import {
  AlarmClock,
  Anchor,
  Aperture,
  Apple,
  Archive,
  ArrowUpRight,
  Award,
  Baby,
  BadgeCheck,
  Banana,
  Battery,
  Beer,
  Bell,
  Bike,
  Bird,
  Bluetooth,
  Book,
  BookOpen,
  Bookmark,
  Bot,
  Brain,
  Briefcase,
  Bug,
  Building,
  Bus,
  Calculator,
  Calendar,
  CalendarDays,
  Camera,
  Car,
  Carrot,
  Castle,
  Cat,
  ChefHat,
  Cherry,
  Circle,
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Code,
  Coffee,
  Compass,
  Cpu,
  CreditCard,
  Crown,
  Database,
  Diamond,
  Dna,
  Dog,
  Droplet,
  Droplets,
  Dumbbell,
  Egg,
  Eraser,
  Eye,
  EyeOff,
  Factory,
  Feather,
  Film,
  Fish,
  Flag,
  Flame,
  Flashlight,
  Flower,
  Flower2,
  Gift,
  GitBranch,
  Gem,
  Globe,
  GraduationCap,
  Grape,
  Hand,
  Handshake,
  HardDrive,
  Hospital,
  Headphones,
  Hexagon,
  Heart,
  HeartHandshake,
  Home,
  Hourglass,
  Image,
  Infinity as InfinityIcon,
  Key,
  Landmark,
  Laptop,
  Leaf,
  Lightbulb,
  Lock,
  Mail,
  Map as MapIcon,
  MapPin,
  Medal,
  Mic,
  Monitor,
  Moon,
  MoonStar,
  Mountain,
  MountainSnow,
  Move,
  Music,
  Octagon,
  Package,
  Paintbrush,
  Palette,
  Paperclip,
  PartyPopper,
  PawPrint,
  PenTool,
  Pencil,
  Pentagon,
  Phone,
  Pill,
  Pin,
  Pizza,
  Plane,
  Plug,
  Printer,
  Puzzle,
  QrCode,
  Rabbit,
  Radio,
  Rainbow,
  RefreshCw,
  Rocket,
  RotateCcw,
  School,
  Scissors,
  Search,
  Server,
  Settings,
  Shield,
  ShieldCheck,
  Ship,
  ShoppingBag,
  ShoppingCart,
  Shuffle,
  Smartphone,
  Smile,
  Snail,
  Snowflake,
  Sparkles,
  Speaker,
  Sprout,
  Square,
  Star,
  Stethoscope,
  StickyNote,
  Store,
  Sun,
  Swords,
  Syringe,
  Tablet,
  Tag,
  Telescope,
  Terminal,
  Tent,
  Target,
  Thermometer,
  ThumbsDown,
  ThumbsUp,
  Timer,
  TrainFront,
  Trash2,
  Turtle,
  Trees,
  Triangle,
  Trophy,
  Truck,
  Tv,
  TrendingUp,
  Umbrella,
  User,
  Users,
  Utensils,
  Video,
  Volcano,
  Wallet,
  Wand,
  Warehouse,
  Waves,
  Wheat,
  Wifi,
  Wind,
  Wine,
  Zap,
} from 'lucide-react'
import { iconTintColor } from './iconTints'

/**
 * The icon catalog — Lucide's line icons in the picker's fixed groups. This
 * module is loaded as its own chunk the first time the picker can be needed
 * (pointer-down on a trigger, or open), so the catalog never weighs on the
 * page's initial load; once the chunk is in, every icon renders instantly.
 */

export interface IconEntry {
  name: string
  icon: LucideIcon
}

function entries(pairs: [string, LucideIcon][]): IconEntry[] {
  return pairs.map(([name, icon]) => ({ name, icon }))
}

export interface IconGroup {
  id: string
  title: string
  items: IconEntry[]
}

export const ICON_GROUPS: IconGroup[] = [
  {
    id: 'objects',
    title: 'Objects',
    items: entries([
      ['Home', Home], ['Star', Star], ['Heart', Heart], ['Bookmark', Bookmark], ['Bell', Bell],
      ['Clock', Clock], ['Calendar', Calendar], ['CalendarDays', CalendarDays], ['Timer', Timer],
      ['Hourglass', Hourglass], ['AlarmClock', AlarmClock], ['Key', Key], ['Lock', Lock],
      ['Mail', Mail], ['Phone', Phone], ['Gift', Gift], ['Lightbulb', Lightbulb],
      ['Book', Book], ['BookOpen', BookOpen], ['Briefcase', Briefcase], ['Music', Music],
      ['Search', Search], ['Settings', Settings], ['Scissors', Scissors], ['Trash2', Trash2],
      ['Archive', Archive], ['Package', Package], ['ShoppingBag', ShoppingBag],
      ['ShoppingCart', ShoppingCart], ['CreditCard', CreditCard], ['Wallet', Wallet],
      ['Tag', Tag], ['Paperclip', Paperclip], ['Pencil', Pencil], ['PenTool', PenTool],
      ['Paintbrush', Paintbrush], ['Palette', Palette], ['Feather', Feather], ['Eraser', Eraser],
      ['StickyNote', StickyNote], ['Pin', Pin], ['Calculator', Calculator], ['Camera', Camera],
      ['Video', Video], ['Film', Film], ['Image', Image], ['Headphones', Headphones],
      ['Speaker', Speaker], ['Battery', Battery], ['Plug', Plug], ['Flashlight', Flashlight],
      ['Compass', Compass], ['Map', MapIcon], ['MapPin', MapPin], ['Globe', Globe],
      ['Anchor', Anchor], ['Printer', Printer], ['Coffee', Coffee], ['Wine', Wine],
      ['Beer', Beer], ['Utensils', Utensils], ['ChefHat', ChefHat],
    ]),
  },
  {
    id: 'people',
    title: 'People',
    items: entries([
      ['User', User], ['Users', Users], ['Smile', Smile], ['Baby', Baby], ['Hand', Hand],
      ['Handshake', Handshake], ['HeartHandshake', HeartHandshake],
      ['GraduationCap', GraduationCap], ['School', School], ['Crown', Crown], ['Mic', Mic],
      ['PartyPopper', PartyPopper], ['ThumbsUp', ThumbsUp], ['ThumbsDown', ThumbsDown],
    ]),
  },
  {
    id: 'nature',
    title: 'Nature',
    items: entries([
      ['Sun', Sun], ['Moon', Moon], ['MoonStar', MoonStar], ['Cloud', Cloud],
      ['CloudSun', CloudSun], ['CloudRain', CloudRain], ['CloudSnow', CloudSnow],
      ['CloudLightning', CloudLightning], ['Rainbow', Rainbow], ['Snowflake', Snowflake],
      ['Droplet', Droplet], ['Droplets', Droplets], ['Waves', Waves], ['Wind', Wind],
      ['Umbrella', Umbrella], ['Thermometer', Thermometer], ['Flame', Flame],
      ['Trees', Trees], ['Leaf', Leaf], ['Flower', Flower], ['Flower2', Flower2],
      ['Sprout', Sprout], ['Mountain', Mountain], ['MountainSnow', MountainSnow],
      ['Volcano', Volcano], ['Tent', Tent], ['Fish', Fish], ['Bird', Bird], ['Bug', Bug],
      ['Cat', Cat], ['Dog', Dog], ['Rabbit', Rabbit], ['Turtle', Turtle], ['Snail', Snail],
      ['PawPrint', PawPrint], ['Egg', Egg],
    ]),
  },
  {
    id: 'food',
    title: 'Food',
    items: entries([
      ['Apple', Apple], ['Banana', Banana], ['Cherry', Cherry], ['Grape', Grape],
      ['Carrot', Carrot], ['Wheat', Wheat], ['Pizza', Pizza], ['Coffee', Coffee],
      ['Wine', Wine], ['Beer', Beer], ['Utensils', Utensils], ['ChefHat', ChefHat],
    ]),
  },
  {
    id: 'travel',
    title: 'Travel',
    items: entries([
      ['Plane', Plane], ['Rocket', Rocket], ['Car', Car], ['Bike', Bike], ['Bus', Bus],
      ['Ship', Ship], ['TrainFront', TrainFront], ['Truck', Truck], ['Landmark', Landmark],
      ['Castle', Castle], ['Building', Building], ['Factory', Factory],
      ['Warehouse', Warehouse], ['Store', Store], ['Hospital', Hospital],
      ['Stethoscope', Stethoscope], ['Pill', Pill], ['Syringe', Syringe], ['Dna', Dna],
      ['Telescope', Telescope], ['Radio', Radio],
    ]),
  },
  {
    id: 'tech',
    title: 'Tech',
    items: entries([
      ['Monitor', Monitor], ['Laptop', Laptop], ['Smartphone', Smartphone],
      ['Tablet', Tablet], ['Tv', Tv], ['Cpu', Cpu], ['HardDrive', HardDrive],
      ['Database', Database], ['Server', Server], ['Terminal', Terminal], ['Code', Code],
      ['GitBranch', GitBranch], ['Wifi', Wifi], ['Bluetooth', Bluetooth], ['QrCode', QrCode],
      ['Aperture', Aperture], ['Eye', Eye], ['EyeOff', EyeOff], ['Shield', Shield],
      ['ShieldCheck', ShieldCheck], ['Bot', Bot], ['Calculator', Calculator],
    ]),
  },
  {
    id: 'symbols',
    title: 'Symbols',
    items: entries([
      ['Zap', Zap], ['Sparkles', Sparkles], ['Gem', Gem], ['Diamond', Diamond],
      ['Infinity', InfinityIcon], ['Circle', Circle], ['Square', Square], ['Triangle', Triangle],
      ['Pentagon', Pentagon], ['Hexagon', Hexagon], ['Octagon', Octagon], ['Flag', Flag],
      ['Trophy', Trophy], ['Medal', Medal], ['Target', Target], ['Dumbbell', Dumbbell],
      ['Swords', Swords], ['Puzzle', Puzzle], ['Award', Award], ['BadgeCheck', BadgeCheck],
      ['Brain', Brain], ['ArrowUpRight', ArrowUpRight], ['TrendingUp', TrendingUp],
      ['RefreshCw', RefreshCw], ['RotateCcw', RotateCcw], ['Shuffle', Shuffle],
      ['Move', Move], ['Wand', Wand],
    ]),
  },
]

const ICONS_BY_NAME = new Map(
  ICON_GROUPS.flatMap((group) => group.items.map((entry) => [entry.name, entry.icon]))
)

/**
 * Renders one glyph reference (`icn:<name>:<tint>` parsed) as its Lucide
 * icon in the tint's color.
 */
export function IconGlyphView({
  name,
  tint,
  size = 20,
  strokeWidth = 1.75,
  className,
}: {
  name: string
  tint: string
  size?: number
  strokeWidth?: number
  className?: string
}) {
  const Icon = ICONS_BY_NAME.get(name) ?? Star
  return (
    <Icon
      className={className}
      style={{ width: size, height: size, color: iconTintColor(tint), flex: 'none' }}
      strokeWidth={strokeWidth}
      aria-hidden="true"
    />
  )
}
