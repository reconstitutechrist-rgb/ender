import React, { useState, useCallback } from 'react';

export interface TabItem {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
  disabled?: boolean;
  icon?: React.ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  defaultActiveId?: string;
  activeId?: string;
  onChange?: (id: string) => void;
  variant?: 'default' | 'pills' | 'underline';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  className?: string;
}

const variantStyles = {
  default: {
    container: 'border-b border-gray-200',
    tab: 'border-b-2 -mb-px',
    active: 'border-primary-500 text-primary-600',
    inactive: 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
  },
  pills: {
    container: 'gap-2',
    tab: 'rounded-lg',
    active: 'bg-primary-100 text-primary-700',
    inactive: 'text-gray-500 hover:text-gray-700 hover:bg-gray-100',
  },
  underline: {
    container: '',
    tab: 'border-b-2',
    active: 'border-primary-500 text-primary-600',
    inactive: 'border-transparent text-gray-500 hover:text-gray-700',
  },
};

const sizeStyles: Record<NonNullable<TabsProps['size']>, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-base',
};

export const Tabs: React.FC<TabsProps> = ({
  items,
  defaultActiveId,
  activeId: controlledActiveId,
  onChange,
  variant = 'default',
  size = 'md',
  fullWidth = false,
  className = '',
}) => {
  const [internalActiveId, setInternalActiveId] = useState(
    defaultActiveId || items[0]?.id
  );

  const activeId = controlledActiveId ?? internalActiveId;
  const styles = variantStyles[variant];

  const handleTabClick = useCallback(
    (id: string) => {
      if (controlledActiveId === undefined) {
        setInternalActiveId(id);
      }
      onChange?.(id);
    },
    [controlledActiveId, onChange]
  );

  const activeItem = items.find((item) => item.id === activeId);

  return (
    <div className={className}>
      {/* Tab list */}
      <div
        className={`flex ${styles.container} ${fullWidth ? '' : ''}`}
        role="tablist"
        aria-label="Tabs"
      >
        {items.map((item) => {
          const isActive = item.id === activeId;
          const isDisabled = item.disabled;

          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              aria-controls={`tabpanel-${item.id}`}
              id={`tab-${item.id}`}
              tabIndex={isActive ? 0 : -1}
              disabled={isDisabled}
              onClick={() => !isDisabled && handleTabClick(item.id)}
              className={`
                ${styles.tab}
                ${sizeStyles[size]}
                ${isActive ? styles.active : styles.inactive}
                ${fullWidth ? 'flex-1' : ''}
                ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
                inline-flex items-center justify-center gap-2 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2
              `}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab panel */}
      {activeItem && (
        <div
          role="tabpanel"
          id={`tabpanel-${activeItem.id}`}
          aria-labelledby={`tab-${activeItem.id}`}
          tabIndex={0}
          className="mt-4 focus:outline-none"
        >
          {activeItem.content}
        </div>
      )}
    </div>
  );
};

Tabs.displayName = 'Tabs';
