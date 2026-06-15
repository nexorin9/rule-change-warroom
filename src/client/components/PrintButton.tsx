import React from 'react';

interface PrintButtonProps {
  label?: string;
  className?: string;
  onBeforePrint?: () => void;
  onAfterPrint?: () => void;
}

export const PrintButton: React.FC<PrintButtonProps> = ({
  label = '打印',
  className = '',
  onBeforePrint,
  onAfterPrint,
}) => {
  const handlePrint = () => {
    onBeforePrint?.();
    window.print();
    onAfterPrint?.();
  };

  return (
    <button className={`print-button ${className}`} onClick={handlePrint} type="button">
      {label}
    </button>
  );
};

export default PrintButton;