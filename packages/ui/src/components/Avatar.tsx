import React from 'react';
import { User } from 'lucide-react';

export interface AvatarProps {
  src?: string;
  alt?: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: 'online' | 'offline' | 'busy' | 'away';
  className?: string;
}

const sizeStyles: Record<NonNullable<AvatarProps['size']>, { container: string; text: string; status: string }> = {
  xs: { container: 'h-6 w-6', text: 'text-xs', status: 'h-1.5 w-1.5 ring-1' },
  sm: { container: 'h-8 w-8', text: 'text-sm', status: 'h-2 w-2 ring-2' },
  md: { container: 'h-10 w-10', text: 'text-base', status: 'h-2.5 w-2.5 ring-2' },
  lg: { container: 'h-12 w-12', text: 'text-lg', status: 'h-3 w-3 ring-2' },
  xl: { container: 'h-16 w-16', text: 'text-xl', status: 'h-4 w-4 ring-2' },
};

const statusColors: Record<NonNullable<AvatarProps['status']>, string> = {
  online: 'bg-green-500',
  offline: 'bg-gray-400',
  busy: 'bg-red-500',
  away: 'bg-yellow-500',
};

// Generate consistent color from name
function getColorFromName(name: string): string {
  const colors = [
    'bg-red-500',
    'bg-orange-500',
    'bg-amber-500',
    'bg-yellow-500',
    'bg-lime-500',
    'bg-green-500',
    'bg-emerald-500',
    'bg-teal-500',
    'bg-cyan-500',
    'bg-sky-500',
    'bg-blue-500',
    'bg-indigo-500',
    'bg-violet-500',
    'bg-purple-500',
    'bg-fuchsia-500',
    'bg-pink-500',
  ];

  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length] ?? 'bg-gray-500';
}

// Get initials from name
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const firstPart = parts[0];
  const lastPart = parts[parts.length - 1];

  if (!firstPart) return '?';

  if (parts.length === 1) {
    return firstPart.substring(0, 2).toUpperCase();
  }

  const firstChar = firstPart[0] ?? '';
  const lastChar = lastPart?.[0] ?? '';
  return (firstChar + lastChar).toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({
  src,
  alt,
  name,
  size = 'md',
  status,
  className = '',
}) => {
  const sizeConfig = sizeStyles[size];
  const bgColor = name ? getColorFromName(name) : 'bg-gray-200';
  const initials = name ? getInitials(name) : null;

  return (
    <div className={`relative inline-block ${className}`}>
      <div
        className={`${sizeConfig.container} rounded-full overflow-hidden flex items-center justify-center ${
          src ? '' : bgColor
        }`}
      >
        {src ? (
          <img
            src={src}
            alt={alt || name || 'Avatar'}
            className="h-full w-full object-cover"
          />
        ) : initials ? (
          <span className={`font-medium text-white ${sizeConfig.text}`}>
            {initials}
          </span>
        ) : (
          <User className="h-1/2 w-1/2 text-gray-400" />
        )}
      </div>

      {status && (
        <span
          className={`absolute bottom-0 right-0 block rounded-full ring-white ${sizeConfig.status} ${statusColors[status]}`}
          aria-label={`Status: ${status}`}
        />
      )}
    </div>
  );
};

Avatar.displayName = 'Avatar';

// Avatar group component
export interface AvatarGroupProps {
  avatars: Array<{ src?: string; name?: string; alt?: string }>;
  max?: number;
  size?: AvatarProps['size'];
  className?: string;
}

export const AvatarGroup: React.FC<AvatarGroupProps> = ({
  avatars,
  max = 4,
  size = 'md',
  className = '',
}) => {
  const visible = avatars.slice(0, max);
  const remaining = avatars.length - max;
  const sizeConfig = sizeStyles[size];

  return (
    <div className={`flex -space-x-2 ${className}`}>
      {visible.map((avatar, index) => (
        <Avatar
          key={index}
          {...avatar}
          size={size}
          className="ring-2 ring-white"
        />
      ))}
      {remaining > 0 && (
        <div
          className={`${sizeConfig.container} rounded-full bg-gray-100 flex items-center justify-center ring-2 ring-white`}
        >
          <span className={`font-medium text-gray-600 ${sizeConfig.text}`}>
            +{remaining}
          </span>
        </div>
      )}
    </div>
  );
};

AvatarGroup.displayName = 'AvatarGroup';
