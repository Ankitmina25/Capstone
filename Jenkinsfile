
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
    }

    environment {
        COMPOSE_PROJECT_NAME = 'diabetes-capstone'

        // MySQL credentials from Jenkins Credentials Manager
        MYSQL_ROOT_PASSWORD = credentials('mysql-root-password')
        MYSQL_APP_PASSWORD  = credentials('mysql-app-password')
    }

    stages {

        stage('Checkout Code') {
            steps {
                echo 'Pulling latest code from GitHub'
                checkout scm
            }
        }

        stage('Load Environment Files') {
            steps {
                withCredentials([
                    file(credentialsId: 'backend-env',
                         variable: 'BACKEND_ENV_FILE'),

                    file(credentialsId: 'frontend-env',
                         variable: 'FRONTEND_ENV_FILE')
                ]) {
                    sh '''
                        set +x

                        echo "Loading environment files..."

                        install -m 600 "$BACKEND_ENV_FILE" backend/.env
                        install -m 600 "$FRONTEND_ENV_FILE" frontend/.env

                        echo "Environment files loaded successfully"
                    '''
                }
            }
        }

        stage('Check Tools') {
            steps {
                sh '''
                    docker --version
                    docker compose version

                    test -f docker-compose.yml
                    test -f backend/Dockerfile
                    test -f frontend/Dockerfile

                    test -f backend/.env
                    test -f frontend/.env

                    test -n "$MYSQL_ROOT_PASSWORD"
                    test -n "$MYSQL_APP_PASSWORD"

                    echo "All required tools and credentials are available"
                '''
            }
        }

        stage('Validate Configuration') {
            steps {
                sh '''
                    set +x
                    docker compose config -q
                    echo "Docker Compose configuration is valid"
                '''
            }
        }

        stage('Build Docker Images') {
            steps {
                echo 'Building Docker images'
                sh '''
                    set +x
                    docker compose build
                '''
            }
        }

        stage('Deploy Application') {
            steps {
                echo 'Deploying application containers'
                sh '''
                    set +x
                    docker compose up -d --remove-orphans
                '''
            }
        }

        stage('Verify Deployment') {
            steps {
                sh '''
                    set -e

                    echo "Checking container health..."

                    for i in $(seq 1 36); do

                        MYSQL=$(docker inspect \
                          --format='{{.State.Health.Status}}' \
                          diabetes_mysql 2>/dev/null || true)

                        BACKEND=$(docker inspect \
                          --format='{{.State.Health.Status}}' \
                          diabetes_backend 2>/dev/null || true)

                        if [ "$MYSQL" = "healthy" ] && \
                           [ "$BACKEND" = "healthy" ]; then
                            echo "Database and backend are healthy"
                            break
                        fi

                        echo "Waiting for services..."
                        sleep 5
                    done

                    MYSQL=$(docker inspect \
                      --format='{{.State.Health.Status}}' diabetes_mysql)

                    BACKEND=$(docker inspect \
                      --format='{{.State.Health.Status}}' diabetes_backend)

                    FRONTEND=$(docker inspect \
                      --format='{{.State.Status}}' diabetes_frontend)

                    test "$MYSQL" = "healthy"
                    test "$BACKEND" = "healthy"
                    test "$FRONTEND" = "running"

                    docker compose ps

                    echo "Deployment verification successful"
                '''
            }
        }
    }

    post {
        success {
            echo 'Deployment successful!'
            sh 'docker compose ps'
        }

        failure {
            echo 'Deployment failed. Checking logs.'
            sh 'docker compose logs --tail=100 || true'
        }

        always {
            sh '''
                rm -f backend/.env frontend/.env
            '''
            echo 'CI/CD pipeline execution completed.'
        }
    }
}
