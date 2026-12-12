import { Navigate, useParams } from 'react-router-dom';
import PageContainer from '@/components/layout/PageContainer';
import RequestScreen from '@/features/booking/RequestScreen';
import { findSampleProfessional } from '@/features/booking/sampleData';

// Request-and-pay flow for one professional from the Nearby tab (example data).
function NearbyRequest() {
  const { proId } = useParams();
  const person = findSampleProfessional(proId);
  if (!person) {
    return <Navigate to="/facility/nearby" replace />;
  }
  return (
    <PageContainer className="max-w-xl">
      <RequestScreen key={person.id} person={person} backPath="/facility/nearby" />
    </PageContainer>
  );
}

export default NearbyRequest;
