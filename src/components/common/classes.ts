import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Class names for plain elements (<button>, <a>, <Link>, <input>, <select>, <textarea>)
 * that can't use the shadcn components directly, e.g. inside server-rendered forms.
 */
// cn() merges conflicting classes (e.g. the base border-transparent vs outline's border-border), as <Button> does.
export const buttonClass = cn(buttonVariants({ variant: "outline" }));
export const primaryButtonClass = cn(buttonVariants({ variant: "default" }));
export const ghostButtonClass = cn(buttonVariants({ variant: "ghost" }));
export const destructiveButtonClass = cn(buttonVariants({ variant: "destructive" }));
export const smallButtonClass = cn(buttonVariants({ variant: "outline", size: "sm" }));

export const inputClass =
  "w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

export const selectClass = cn(inputClass, "h-8 py-0 pr-7");

export const labelClass = "text-[13px] font-medium text-foreground";
