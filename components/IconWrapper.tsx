import type React from "react";
import { type ComponentType } from "react";
import { type LucideIcon } from "lucide-react";

interface IconWrapperProps {
  icon: LucideIcon | ComponentType<{ className?: string }>;
}

export const IconWrapper: React.FC<IconWrapperProps> = ({ icon: Icon }) => (
  <Icon className="w-[1em] h-[1em] inline-block align-text-bottom" />
);
