import React from 'react';

interface CardProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
  footer?: React.ReactNode;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({ title, children, className = '', footer, onClick }) => {
  return (
    <div
      className={`card ${className} ${onClick ? 'card--clickable' : ''}`}
      onClick={onClick}
    >
      {title && <div className="card-title">{title}</div>}
      <div className="card-body">{children}</div>
      {footer && <div className="card-footer">{footer}</div>}
    </div>
  );
};

export default Card;