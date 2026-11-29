import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '../../lib/utils';
import { UI_KIT_SPEC } from '../../ui-kit/uiKitSpec';

export type ButtonVariant = 'default' | 'ghost' | 'frame' | 'gold';
export type ButtonState = 'normal' | 'pressed' | 'disabled';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  asChild?: boolean;
  state?: ButtonState;
}

const variantClasses: Record<ButtonVariant, string> = {
  default: 'inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground',
  ghost: 'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium hover:bg-accent',
  frame: 'sf-btn inline-flex items-center gap-2 font-pixel text-sf-sm',
  gold: 'sf-btn sf-btn-gold inline-flex items-center gap-2 font-pixel text-sf-sm',
};

const BUTTON_IMAGE: Record<ButtonState, string> = {
  normal: '/assets/ui/button-normal.png',
  pressed: '/assets/ui/button-pressed.png',
  disabled: '/assets/ui/button-disabled.png',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', asChild = false, className, type = 'button', state, style, disabled, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  const kit = state ? UI_KIT_SPEC.find((entry) => entry.name === `button-${state}`) : undefined;
  const kitStyle =
    state && kit
      ? {
          borderImageSource: `url(${BUTTON_IMAGE[state]})`,
          borderImageSlice: kit.border.top,
          borderImageWidth: kit.width,
          borderImageRepeat: 'stretch' as const,
          minWidth: 44,
          minHeight: 44,
        }
      : {};
  const isDisabled = Boolean(disabled || state === 'disabled');
  return (
    <Comp
      ref={ref}
      {...(asChild ? {} : { type })}
      className={cn(variantClasses[variant], className)}
      style={{ ...kitStyle, ...style }}
      data-state={state}
      disabled={asChild ? disabled : isDisabled}
      {...props}
    />
  );
});
