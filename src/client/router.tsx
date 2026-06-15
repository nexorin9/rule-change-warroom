import { createBrowserRouter, Navigate } from 'react-router-dom';
import MedicalAffairsView from './views/MedicalAffairsView';
import InsuranceView from './views/InsuranceView';
import PharmacyView from './views/PharmacyView';
import InfoTechView from './views/InfoTechView';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Navigate to="/medical-affairs" replace />,
  },
  {
    path: '/medical-affairs',
    element: <MedicalAffairsView />,
  },
  {
    path: '/insurance',
    element: <InsuranceView />,
  },
  {
    path: '/pharmacy',
    element: <PharmacyView />,
  },
  {
    path: '/info-tech',
    element: <InfoTechView />,
  },
]);

export default router;