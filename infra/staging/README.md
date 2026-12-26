# Tibyan Kids staging server

For Ubuntu 24.04 (x86-64). The server needs the internet: the database is MongoDB Atlas, and emails, payments and the
https certificate come from outside.

## Before you start

- A domain name whose DNS **A record** is this server's public IP address. Ports 80 and 443 reach the server.
- A MongoDB Atlas project only for staging, with a database user, and this server's public IP address under
  **Network Access**.
- A real email address for the first admin.
- About 100 GB of free disk with the AI. The three recitation models used 6.8 GB of memory on the graphics card.

## 1. Pack it, on the development computer

```bash
node infra/staging/pack.mjs
```

Copy the folder `staging-bundle` to a USB drive formatted as **exFAT** (FAT32 cannot hold a file over 4 GB).

## 2. Copy it to the server

`lsblk` shows the drive's name, here `sdb1`.

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2
sudo mkdir -p /mnt/usb /opt/tibyan
sudo mount /dev/sdb1 /mnt/usb
sudo cp -r /mnt/usb/staging-bundle/. /opt/tibyan/
sudo umount /mnt/usb
```

With the firewall on: `sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443`.

## 3. Start it

```bash
cd /opt/tibyan
sudo bash setup.sh
sudo docker compose run --rm api node scripts/create-first-admin.js
```

`setup.sh` asks for the domain and the database, and makes every secret itself. Then sign in, and finish in
**Admin → Settings**: email first, then payments, starting with PayPal's test mode. **Ready for launch** shows
what is left. Keep a copy of `/opt/tibyan/.env` somewhere safe.

## 4. The real AI

Until this is done no recitation is marked right or wrong: each one counts as unsure.

```bash
sudo ubuntu-drivers install && sudo reboot
```

Install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html)
(the steps for apt), then:

```bash
sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker
cd /opt/tibyan && sudo bash setup-ai.sh
```

`sudo bash setup-ai.sh ai voice translate` also starts the pet's voice, which shares the card, and the content
team's translation, which runs on the processor.

## Updating

Pack again, repeat the copy of step 2 and run `sudo bash setup.sh`. `.env` and `data/` stay. After a change in
`services/`, run `setup-ai.sh` again too.

## Looking after it

| What            | How                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------- |
| What runs       | `sudo docker compose ps`                                                                 |
| What went wrong | `sudo docker compose logs --tail 100 api`                                                |
| Stop and start  | `sudo docker compose stop`, `sudo docker compose up -d`                                  |
| Backup          | `/opt/tibyan/data` and `/opt/tibyan/.env`, kept apart, and the database with `mongodump` |

Everything starts again by itself after a restart of the server.
