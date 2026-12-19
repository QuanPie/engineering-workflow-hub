import { Link, type LinkProps } from "react-router-dom";

interface ArrowLinkProps extends Omit<LinkProps, "className" | "children"> {
  label: string;
  direction?: "back" | "forward";
  className?: string;
  iconSizeClass?: string;
}

export function ArrowLink({
  label,
  direction = "forward",
  className = "text-sm font-medium text-primary",
  iconSizeClass = "text-[16px]",
  ...rest
}: ArrowLinkProps) {
  const icon = (
    <span className={`material-symbols-outlined ${iconSizeClass} leading-none shrink-0`}>
      {direction === "back" ? "arrow_back" : "arrow_forward"}
    </span>
  );

  return (
    <Link
      {...rest}
      className={`inline-flex items-center gap-1 leading-none border-b border-transparent hover:border-current pb-0.5 transition-colors ${className}`}
    >
      {direction === "back" && icon}
      <span>{label}</span>
      {direction === "forward" && icon}
    </Link>
  );
}
