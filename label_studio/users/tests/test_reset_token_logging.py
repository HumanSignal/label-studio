from organizations.tests.factories import OrganizationFactory
from rest_framework.test import APITestCase


class TestUserResetTokenLogging(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = OrganizationFactory()
        cls.user = cls.organization.created_by

    def test_new_token_is_not_logged(self):
        self.client.force_authenticate(user=self.user)

        with self.assertLogs('users.api', level='DEBUG') as logs:
            response = self.client.post('/api/current-user/reset-token/')

        assert response.status_code == 201
        assert response.json()['token'] not in '\n'.join(logs.output)
