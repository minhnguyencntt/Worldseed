import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cn } from '../../lib/utils';
import { nineSliceStyle } from './Frame';
import { bodyTextStyle } from '../../theme/fonts';

export type ButtonVariant = 'default' | 'ghost' | 'frame' | 'gold' | 'tab';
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
  tab: 'sf-btn inline-flex items-center justify-center',
};

// Kit picture name for a button: disabled, pressed, tab, or normal, in that order.
function buttonImageName(variant: ButtonVariant, state: ButtonState, disabled: boolean): string {
  if (disabled || state === 'disabled') return 'button-disabled';
  if (state === 'pressed') return 'button-pressed';
  if (variant === 'tab') return 'tab';
  return 'button-normal';
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', asChild = false, className, type = 'button', state = 'normal', style, disabled, ...props },
  ref,
) {
  const Comp = asChild ? Slot : 'button';
  const isDisabled = Boolean(disabled || state === 'disabled');
  const kitStyle = nineSliceStyle(buttonImageName(variant, state, isDisabled));
  return (
    <Comp
      ref={ref}
      {...(asChild ? {} : { type })}
      className={cn(variantClasses[variant], className)}
      style={{ ...kitStyle, minWidth: 44, minHeight: 44, ...(variant === 'tab' ? bodyTextStyle : {}), ...style }}
      data-state={state}
      disabled={asChild ? disabled : isDisabled}
      {...props}
    />
  );
});
