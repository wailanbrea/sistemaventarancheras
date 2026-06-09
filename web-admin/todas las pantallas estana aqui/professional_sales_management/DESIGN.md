---
name: Professional Sales Management
colors:
  surface: '#f9f9ff'
  surface-dim: '#d5dae8'
  surface-bright: '#f9f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f0f3ff'
  surface-container: '#e9eefc'
  surface-container-high: '#e3e8f6'
  surface-container-highest: '#dde2f1'
  on-surface: '#161c26'
  on-surface-variant: '#414751'
  inverse-surface: '#2b313b'
  inverse-on-surface: '#ecf0ff'
  outline: '#727783'
  outline-variant: '#c1c6d3'
  surface-tint: '#065fae'
  primary: '#004583'
  on-primary: '#ffffff'
  primary-container: '#005dac'
  on-primary-container: '#bfd7ff'
  inverse-primary: '#a6c8ff'
  secondary: '#505e7d'
  on-secondary: '#ffffff'
  secondary-container: '#ccdafe'
  on-secondary-container: '#515f7e'
  tertiary: '#004c5c'
  on-tertiary: '#ffffff'
  tertiary-container: '#00657b'
  on-tertiary-container: '#95e0f9'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d4e3ff'
  primary-fixed-dim: '#a6c8ff'
  on-primary-fixed: '#001c3a'
  on-primary-fixed-variant: '#004786'
  secondary-fixed: '#d8e2ff'
  secondary-fixed-dim: '#b8c6ea'
  on-secondary-fixed: '#0b1b36'
  on-secondary-fixed-variant: '#394764'
  tertiary-fixed: '#b3ebff'
  tertiary-fixed-dim: '#86d1ea'
  on-tertiary-fixed: '#001f27'
  on-tertiary-fixed-variant: '#004e5f'
  background: '#f9f9ff'
  on-background: '#161c26'
  surface-variant: '#dde2f1'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 57px
    fontWeight: '400'
    lineHeight: 64px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: 0px
  headline-md:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: 0px
  title-lg:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: '500'
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '500'
    lineHeight: 24px
    letterSpacing: 0.15px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0.5px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0.25px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.5px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 8dp
  edge_margin: 16dp
  card_padding: 16dp
  gutter: 12dp
  touch_target_min: 48dp
---

## Brand & Style

This design system is built for the high-velocity environment of sales and management, where clarity and efficiency are paramount. The brand personality is **Professional, Reliable, and Systematic**, designed to instill confidence in corporate users handling sensitive data and transactions.

The visual style follows a **Corporate Modern** approach, leveraging the structural principles of Material Design 3. It prioritizes high legibility and a logical information hierarchy. By utilizing generous white space and a "Card-on-Surface" architecture, the UI minimizes cognitive load, allowing users to navigate complex sales pipelines and inventory lists with ease. The interface feels light yet grounded, evoking an emotional response of organized productivity.

## Colors

The palette is anchored by **Corporate Blue (#005DAC)**, a color that communicates stability and authority. This primary shade is used for key actions, active states, and branding elements. 

- **Background & Surfaces:** A clean off-white (#F9F9F9) is used for the global background to provide a subtle contrast against the pure white (#FFFFFF) card containers.
- **Borders:** A soft muted blue-grey (#C1C6D4) is used for structural dividers and input outlines, ensuring the UI feels defined but not aggressive.
- **Status Colors:** Semantic colors for "Éxito" (Success) and "Error" are integrated to provide immediate feedback on sales operations and form submissions.

## Typography

This design system utilizes **Inter** for all text levels to ensure maximum legibility on mobile displays. The hierarchy is strictly enforced:
- **Headlines:** Use Semi-Bold weights for titles such as "Resumen de Ventas" to provide clear entry points.
- **Body:** Uses a standard weight for long-form data and descriptions.
- **Labels:** Used for metadata, button text (uppercase optional), and helper text.
- **Language:** All nomenclature must be in Spanish (e.g., "Buscar", "Ajustes", "Enviar").

## Layout & Spacing

The layout follows a **fluid grid** model optimized for vertical mobile formats. 
- **Margins:** A consistent 16dp margin is applied to the left and right of the screen.
- **Spacing Rhythm:** Based on an 8dp baseline grid. Elements should be spaced in increments of 8 (8, 16, 24, 32).
- **Safe Areas:** Ensure content avoids the system status bar and the bottom navigation gesture area.
- **Verticality:** Content should be stacked vertically within scrollable containers to facilitate one-handed use.

## Elevation & Depth

To maintain a modern, clean aesthetic, depth is communicated through **tonal layers and ambient shadows**.
- **Level 0 (Background):** #F9F9F9, no shadow.
- **Level 1 (Cards):** #FFFFFF surface with a very soft, diffused shadow (Blur: 8dp, Y: 2dp, Opacity: 4% Black). 
- **Level 2 (Active States/Floating):** Higher elevation with a more pronounced shadow for elements like Floating Action Buttons (FABs) or active dropdowns.
- **Outlines:** Use the #C1C6D4 border color for inactive states of input fields and card strokes to keep the UI flat and non-distracting.

## Shapes

The shape language is friendly yet professional, moving away from sharp corners to improve visual flow.
- **Cards:** Use a radius between 16dp and 24dp depending on size. Large containers like dashboard summaries should use 24dp.
- **Buttons:** Fully rounded (pill-shaped) or 16dp radius to ensure they appear "tappable."
- **Inputs:** 12dp rounded corners to harmonize with the larger card shapes.
- **Chips:** Fully rounded (pill) for status indicators and filter tags.

## Components

All components are designed for high touch-accuracy and ease of implementation in Jetpack Compose.

- **Buttons:** Large primary buttons ("Botón Principal") use the Primary Blue background with white text. Height should be at least 56dp for main actions.
- **Cards:** Pure white backgrounds with 16dp internal padding. Use for "Pedidos Recientes" or "Métricas de Usuario."
- **Chips:** Used for "Filtros" or "Estados" (e.g., "Pendiente", "Completado"). These use a light tonal fill of the primary color or semantic colors.
- **Top Bar:** A compact `CenterAlignedTopAppBar` or `TopAppBar` with a clear title and "Perfil" or "Notificaciones" actions.
- **Bottom Navigation:** A 5-section bar (e.g., Inicio, Ventas, Clientes, Inventario, Más) with clear icons and labels in Spanish.
- **Input Fields:** Outlined text fields with clear "Etiquetas" (Labels) and "Texto de ayuda" (Placeholder).
- **Lists:** Clean rows with 16dp horizontal padding and subtle dividers (#C1C6D4 at 0.5dp thickness).