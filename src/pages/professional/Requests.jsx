import PageContainer from '@/components/layout/PageContainer';
import ProRequestsScreen from '@/features/booking/ProRequestsScreen';

// Professional "Requests" tab: hospitals asking for their time (example requests
// until booking requests are stored).
function Requests() {
  return (
    <PageContainer className="max-w-xl">
      <ProRequestsScreen />
    </PageContainer>
  );
}

export default Requests;
