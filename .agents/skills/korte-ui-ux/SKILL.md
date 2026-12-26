---
name: korte-ui-ux
description: Define y revisa propuestas de interfaz para Korte, con énfasis en móviles, tablets, agenda y reserva pública. Aplica estos criterios a cambios visuales autorizados.
---

# UI y UX de Korte

## Aprobación

El rediseño de Korte requiere autorización de A8. Presenta las propuestas visuales al propietario y obtén su aprobación antes de implementarlas. Las comprobaciones manuales y visuales se rigen por [AGENTS.md](../../../AGENTS.md).

## Criterios

- Desarrolla una identidad propia, premium, moderna y profesional. Usa referencias para evaluar patrones de interacción y evita copiar interfaces propietarias. Reutiliza componentes y tokens de `src/components/ui` y `src/styles` para mantener coherencia en tipografía, color y espaciado.
- Diseña primero para móviles y tablets. Mantén legibilidad y contraste, foco visible, acceso por teclado, etiquetas claras y controles táctiles cómodos. Usa texto o iconos con etiquetas accesibles además del color para distinguir estados.
- Haz visible la acción principal, reduce pasos de navegación y conserva el contexto al cambiar de vista. En el calendario, facilita reconocer la fecha activa, la disponibilidad y los bloqueos.
- Simplifica los formularios con campos necesarios y errores junto al campo correspondiente. En la reserva pública, guía al cliente de la selección de servicio y horario a la confirmación, con las condiciones de pago claras en el momento de elegir.
- Define estados vacíos, de carga, éxito y error con mensajes breves y un siguiente paso cuando corresponda. Conserva los datos ingresados ante errores recuperables cuando sea posible.
