import React from 'react';

interface PistachioIconProps {
  className?: string;
}

/**
 * Иконка логотипа Pistachio-IR из пользовательского изображения.
 */
export const PistachioIcon: React.FC<PistachioIconProps> = ({ className = 'h-7 w-7' }) => (
  <img
    src="./assets/aistudio/image_a07de301.png"
    alt="Pistachio-IR"
    className={`object-contain select-none ${className}`}
    draggable={false}
  />
);
